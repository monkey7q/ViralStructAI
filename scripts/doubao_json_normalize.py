import asyncio
import json
import sys
from pathlib import Path

from volcenginesdkarkruntime import AsyncArk


def extract_text(response_dump):
    output_text = response_dump.get("output_text")
    if isinstance(output_text, str) and output_text.strip():
        return output_text.strip()

    for item in response_dump.get("output", []) or []:
        for content in item.get("content", []) or []:
            content_type = content.get("type")
            text = content.get("text")
            if content_type in {"output_text", "text"} and isinstance(text, str) and text.strip():
                return text.strip()

    return ""


async def main():
    payload_path = Path(sys.argv[1])
    payload = json.loads(payload_path.read_text(encoding="utf-8"))

    client = AsyncArk(
        base_url=payload["baseUrl"],
        api_key=payload["apiKey"],
    )

    response = await client.chat.completions.create(
        model=payload["model"],
        messages=[
            {
                "role": "system",
                "content": payload["systemPrompt"],
            },
            {
                "role": "user",
                "content": payload["userContent"],
            },
        ],
        temperature=0,
        stream=False,
    )

    response_dump = response.model_dump()
    text = ""
    choices = response_dump.get("choices") or []
    if choices:
        message = choices[0].get("message") or {}
        content = message.get("content")
        if isinstance(content, str):
            text = content.strip()

    if not text:
        text = extract_text(response_dump)

    if not text:
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": "PYTHON_SDK_EMPTY_TEXT_RESPONSE",
                    "rawResponse": response_dump,
                },
                ensure_ascii=False,
            )
        )
        return

    print(
        json.dumps(
            {
                "ok": True,
                "text": text,
                "rawResponse": response_dump,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": str(exc),
                },
                ensure_ascii=False,
            )
        )
        sys.exit(1)
