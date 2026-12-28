#!/usr/bin/env python3
"""Persistent translation worker for Bothy Translator Offline v2.

The HTTP service keeps exactly one of these workers alive. A worker loads the
model(s) for one direct or English-pivot route and receives JSON lines on stdin.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

APP_DIR = Path(__file__).resolve().parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))


def emit(payload: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()


class Tokenizer:
    def encode(self, text: str) -> list[str]:
        raise NotImplementedError

    def decode(self, pieces: list[str]) -> str:
        raise NotImplementedError


class SentencePieceTokenizer(Tokenizer):
    def __init__(self, model_file: Path) -> None:
        import sentencepiece as spm

        self.processor = spm.SentencePieceProcessor(model_file=str(model_file))

    def encode(self, text: str) -> list[str]:
        return list(self.processor.encode(text, out_type=str))

    def decode(self, pieces: list[str]) -> str:
        return self.processor.decode_pieces(pieces).replace("▁", " ").replace("_", " ").strip()


class BPETokenizer(Tokenizer):
    def __init__(self, model_file: Path, from_code: str, to_code: str) -> None:
        from sacremoses.normalize import MosesPunctNormalizer
        from sacremoses.tokenize import MosesDetokenizer, MosesTokenizer
        from bpe import BPE

        self.normalizer = MosesPunctNormalizer(lang=from_code)
        self.tokenizer = MosesTokenizer(lang=from_code)
        self.detokenizer = MosesDetokenizer(lang=to_code)
        self.bpe = BPE(model_file)

    def encode(self, text: str) -> list[str]:
        normalized = self.normalizer.normalize(text)
        tokenized = self.tokenizer.tokenize(normalized)
        return self.bpe.segment_tokens(tokenized)

    def decode(self, pieces: list[str]) -> str:
        merged = " ".join(pieces).replace("@@ ", "")
        return self.detokenizer.detokenize(merged.split(" ")).strip()


@dataclass(frozen=True)
class PackageSpec:
    path: Path
    from_code: str
    to_code: str
    target_prefix: str = ""

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> "PackageSpec":
        return cls(
            path=Path(str(data["path"])).resolve(),
            from_code=str(data["from_code"]),
            to_code=str(data["to_code"]),
            target_prefix=str(data.get("target_prefix") or ""),
        )


class PackageEngine:
    def __init__(self, spec: PackageSpec, settings: dict[str, Any]) -> None:
        import ctranslate2

        self.spec = spec
        os.chdir(spec.path)  # the libraries get plain names: on Windows they can't open a path with an "ü" in it
        model_path = Path("model")
        if not (model_path / "model.bin").is_file() and not (model_path / "model.bin").exists():
            # CTranslate2 can also use sharded model files; config.json is the
            # most stable required marker across versions.
            if not (model_path / "config.json").is_file():
                raise RuntimeError(f"CTranslate2 model missing in {spec.path}")

        sp_path = Path("sentencepiece.model")
        bpe_path = Path("bpe.model")
        if sp_path.is_file():
            self.tokenizer: Tokenizer = SentencePieceTokenizer(sp_path)
            self.tokenizer_kind = "sentencepiece"
        elif bpe_path.is_file():
            self.tokenizer = BPETokenizer(bpe_path, spec.from_code, spec.to_code)
            self.tokenizer_kind = "bpe"
        else:
            raise RuntimeError(f"No sentencepiece.model or bpe.model in {spec.path}")

        kwargs = {
            "device": "cpu",
            "inter_threads": max(1, int(settings.get("inter_threads", 1))),
            "intra_threads": max(1, int(settings.get("intra_threads", 2))),
        }
        requested_compute = str(settings.get("compute_type") or "int8")
        try:
            self.translator = ctranslate2.Translator(str(model_path), compute_type=requested_compute, **kwargs)
            self.compute_type = requested_compute
        except Exception:
            self.translator = ctranslate2.Translator(str(model_path), compute_type="auto", **kwargs)
            self.compute_type = "auto"
        self.beam_size = max(1, int(settings.get("beam_size", 2)))
        self.max_batch_size = max(1, int(settings.get("max_batch_size", 8)))

    def translate_many(self, texts: list[str]) -> list[str]:
        if not texts:
            return []
        tokenized = [self.tokenizer.encode(text) for text in texts]
        target_prefix = None
        if self.spec.target_prefix:
            target_prefix = [[self.spec.target_prefix] for _ in tokenized]
        results = self.translator.translate_batch(
            tokenized,
            target_prefix=target_prefix,
            replace_unknowns=True,
            max_batch_size=self.max_batch_size,
            batch_type="tokens",
            beam_size=self.beam_size,
            num_hypotheses=1,
            length_penalty=0.2,
            return_scores=False,
        )
        output: list[str] = []
        for result in results:
            pieces = list(result.hypotheses[0])
            value = self.tokenizer.decode(pieces)
            prefix = self.spec.target_prefix
            if prefix and value.startswith(prefix):
                value = value[len(prefix):].lstrip()
            output.append(value)
        return output


_SENTENCE_RE = re.compile(r"[^.!?。！？\n]+(?:[.!?。！？]+(?=\s|$)|$)[ \t]*", re.UNICODE)


def _split_long(text: str, limit: int = 320) -> list[str]:
    if len(text) <= limit:
        return [text]
    chunks: list[str] = []
    current = ""
    for token in re.split(r"(\s+)", text):
        if not token:
            continue
        if current and len(current) + len(token) > limit:
            chunks.append(current)
            current = token
        else:
            current += token
    if current:
        chunks.append(current)
    return chunks


def split_preserving(text: str) -> list[dict[str, Any]]:
    """Split text into translatable spans while preserving newlines verbatim."""
    segments: list[dict[str, Any]] = []
    for line in text.splitlines(keepends=True):
        content = line.rstrip("\r\n")
        ending = line[len(content):]
        if content:
            cursor = 0
            matches = list(_SENTENCE_RE.finditer(content))
            if not matches:
                matches = []
            for match in matches:
                if match.start() > cursor:
                    for part in _split_long(content[cursor:match.start()]):
                        segments.append({"translate": bool(part.strip()), "text": part})
                for part in _split_long(match.group(0)):
                    segments.append({"translate": bool(part.strip()), "text": part})
                cursor = match.end()
            if cursor < len(content):
                for part in _split_long(content[cursor:]):
                    segments.append({"translate": bool(part.strip()), "text": part})
        if ending:
            segments.append({"translate": False, "text": ending})
    if text and not text.splitlines(keepends=True):
        segments.append({"translate": True, "text": text})
    if not segments and text:
        segments.append({"translate": bool(text.strip()), "text": text})
    return segments


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--route", required=True, help="JSON file containing route and worker settings")
    args = parser.parse_args()
    for stream in (sys.stdin, sys.stdout):
        stream.reconfigure(encoding="utf-8")  # Windows would use its own character set
    route_data = json.loads(Path(args.route).read_text(encoding="utf-8"))
    settings = dict(route_data.get("settings") or {})
    specs = [PackageSpec.from_json(item) for item in route_data.get("route", [])]
    if not specs:
        raise SystemExit("Worker route is empty")

    started = time.monotonic()
    engines = [PackageEngine(spec, settings) for spec in specs]
    emit({
        "event": "ready",
        "route": [[e.spec.from_code, e.spec.to_code] for e in engines],
        "load_seconds": round(time.monotonic() - started, 3),
        "compute_types": [e.compute_type for e in engines],
        "tokenizers": [e.tokenizer_kind for e in engines],
        "pid": os.getpid(),
    })

    for raw in sys.stdin:
        try:
            request = json.loads(raw)
            command = request.get("command")
            request_id = str(request.get("id") or "")
            if command == "shutdown":
                emit({"event": "stopped", "id": request_id})
                return 0
            if command == "ping":
                emit({"event": "pong", "id": request_id})
                continue
            if command != "translate":
                raise ValueError("Unknown worker command")

            text = str(request.get("text") or "")
            segments = split_preserving(text)
            indices = [i for i, segment in enumerate(segments) if segment["translate"]]
            values = [segments[i]["text"].strip() for i in indices]
            translated = values
            started_request = time.monotonic()
            for engine in engines:
                translated = engine.translate_many(translated)
            for index, value in zip(indices, translated):
                original = str(segments[index]["text"])
                leading = original[: len(original) - len(original.lstrip())]
                trailing = original[len(original.rstrip()):]
                segments[index]["text"] = leading + value.strip() + trailing
            result = "".join(str(segment["text"]) for segment in segments)
            for index, segment in enumerate(segments):
                emit({"event": "segment", "id": request_id, "index": index, "text": segment["text"], "translated": segment["translate"]})
            emit({
                "event": "done",
                "id": request_id,
                "translation": result,
                "duration_seconds": round(time.monotonic() - started_request, 3),
            })
        except Exception as exc:
            emit({"event": "error", "id": str(locals().get("request_id", "")), "error": str(exc), "type": type(exc).__name__})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
