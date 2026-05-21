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

    image_paths = [Path(image_path).resolve() for image_path in payload["imagePaths"]]
    content = []
    for image_path in image_paths:
        content.append(
            {
                "type": "input_image",
                "image_url": f"file://{image_path.as_posix()}",
            }
        )

    content.append(
        {
            "type": "input_text",
            "text": payload["prompt"],
        }
    )

    response = await client.responses.create(
        model=payload["model"],
        input=[
            {
                "role": "user",
                "content": content,
            }
        ],
    )

    response_dump = response.model_dump()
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
