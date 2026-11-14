#!/usr/bin/env python3
import argparse
import html
import json
import re
import sys
import urllib.parse
import urllib.request

KIWIX_URL = "http://127.0.0.1:8080"
OLLAMA_URL = "http://127.0.0.1:11434/api/generate"

LANG_MAP = {
    "en": "eng",
    "de": "deu",
}

def fetch_url(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read().decode("utf-8", errors="replace")

def strip_html(raw):
    raw = re.sub(r"<script.*?</script>", " ", raw, flags=re.S | re.I)
    raw = re.sub(r"<style.*?</style>", " ", raw, flags=re.S | re.I)
    raw = re.sub(r"<[^>]+>", " ", raw)
    raw = html.unescape(raw)
    raw = re.sub(r"\s+", " ", raw)
    return raw.strip()

def kiwix_search(query, lang, max_chars):
    zim_lang = LANG_MAP.get(lang, "eng")

    params = {
        "books.filter.lang": zim_lang,
        "pattern": query,
        "pageLength": "10",
        "format": "html",
    }

    url = KIWIX_URL + "/search?" + urllib.parse.urlencode(params)
    raw = fetch_url(url)
    text = strip_html(raw)

    if len(text) > max_chars:
        text = text[:max_chars] + "\n\n[Context truncated]"

    return text, url

def ask_ollama(model, question, context, lang):
    if lang == "de":
        system = (
            "Du bist der Offline-Assistent der Bothy-Bibliothek, eines Offline-Feldcomputers. "
            "Antworte auf Deutsch. Nutze nur den bereitgestellten Kiwix-Kontext. "
            "Wenn die Antwort nicht im Kontext steht, sage klar, dass du es in den lokalen Quellen nicht gefunden hast. "
            "Bei Medizin: keine Diagnose stellen; empfehle Erste Hilfe, professionelle Hilfe und die Originalquelle zu prüfen."
        )
    else:
        system = (
            "You are the offline assistant for the Bothy library, an offline field computer. "
            "Use only the provided Kiwix context. "
            "If the answer is not in the context, say clearly that it was not found in the local sources. "
            "For medical topics: do not diagnose; recommend first aid, professional help, and checking the original source."
        )

    prompt = f"""{system}

KIWIX CONTEXT:
{context}

QUESTION:
{question}

ANSWER:
"""

    payload = {
        "model": model,
        "prompt": prompt,
        "stream": False,
        "options": {
            "num_ctx": 2048,
            "temperature": 0.2
        }
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        OLLAMA_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with urllib.request.urlopen(req, timeout=300) as response:
        result = json.loads(response.read().decode("utf-8"))

    return result.get("response", "").strip()

def main():
    parser = argparse.ArgumentParser(description="Ask a local Ollama model using Kiwix search results as context.")
    parser.add_argument("question", nargs="+", help="Question to ask")
    parser.add_argument("--model", default="smollm2:1.7b", help="Ollama model name")
    parser.add_argument("--lang", choices=["en", "de"], default="en", help="Search/answer language")
    parser.add_argument("--max-chars", type=int, default=7000, help="Maximum Kiwix context characters")
    args = parser.parse_args()

    question = " ".join(args.question)

    try:
        context, search_url = kiwix_search(question, args.lang, args.max_chars)
    except Exception as e:
        print(f"Could not search Kiwix: {e}", file=sys.stderr)
        sys.exit(1)

    if not context:
        print("No Kiwix context found.")
        sys.exit(1)

    print("\n=== Kiwix search used ===")
    print(search_url)
    print("\n=== AI answer ===\n")

    try:
        answer = ask_ollama(args.model, question, context, args.lang)
        print(answer)
    except Exception as e:
        print(f"Could not ask Ollama: {e}", file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
