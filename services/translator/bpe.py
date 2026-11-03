#!/usr/bin/env python3
"""Small byte-pair encoder compatible with classic subword-nmt BPE codes.

The implementation intentionally covers the format used by older Argos Translate
packages. Newer packages normally use SentencePiece instead.
"""
from __future__ import annotations

from pathlib import Path
from typing import Iterable, TextIO


def _pairs(word: tuple[str, ...]) -> set[tuple[str, str]]:
    return set(zip(word, word[1:]))


class BPE:
    def __init__(self, source: TextIO | Path | str, separator: str = "@@") -> None:
        self.separator = separator
        if hasattr(source, "read"):
            lines = source.readlines()  # type: ignore[union-attr]
        else:
            lines = Path(source).read_text(encoding="utf-8").splitlines()
        self.version = (0, 1)
        codes: dict[tuple[str, str], int] = {}
        rank = 0
        for raw in lines:
            line = raw.strip()
            if not line:
                continue
            if line.startswith("#version:"):
                try:
                    self.version = tuple(int(part) for part in line.split(":", 1)[1].strip().split("."))  # type: ignore[assignment]
                except Exception:
                    self.version = (0, 1)
                continue
            if line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) != 2:
                continue
            pair = (parts[0], parts[1])
            if pair not in codes:
                codes[pair] = rank
                rank += 1
        self.codes = codes
        self.cache: dict[str, tuple[str, ...]] = {}

    def encode_word(self, token: str) -> tuple[str, ...]:
        if token in self.cache:
            return self.cache[token]
        if not token:
            return (token,)

        if self.version >= (0, 2):
            word = tuple(token[:-1]) + (token[-1] + "</w>",)
        else:
            word = tuple(token) + ("</w>",)

        pairs = _pairs(word)
        while pairs:
            best = min(pairs, key=lambda pair: self.codes.get(pair, 10**15))
            if best not in self.codes:
                break
            first, second = best
            merged: list[str] = []
            index = 0
            while index < len(word):
                try:
                    next_index = word.index(first, index)
                except ValueError:
                    merged.extend(word[index:])
                    break
                merged.extend(word[index:next_index])
                index = next_index
                if index < len(word) - 1 and word[index] == first and word[index + 1] == second:
                    merged.append(first + second)
                    index += 2
                else:
                    merged.append(word[index])
                    index += 1
            word = tuple(merged)
            if len(word) == 1:
                break
            pairs = _pairs(word)

        if word and word[-1] == "</w>":
            word = word[:-1]
        elif word and word[-1].endswith("</w>"):
            word = word[:-1] + (word[-1][:-4],)
        self.cache[token] = word
        return word

    def segment_tokens(self, tokens: Iterable[str]) -> list[str]:
        output: list[str] = []
        for token in tokens:
            pieces = self.encode_word(token)
            if not pieces:
                continue
            output.extend(piece + self.separator for piece in pieces[:-1])
            output.append(pieces[-1])
        return output
