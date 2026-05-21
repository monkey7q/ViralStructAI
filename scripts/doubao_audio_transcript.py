import asyncio
import json
import sys
from pathlib import Path

from volcenginesdkarkruntime import AsyncArk

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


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

    audio_path = Path(payload["audioPath"]).resolve()
    with audio_path.open("rb") as audio_file:
        uploaded_file = await client.files.create(
            file=audio_file,
            purpose="user_data",
        )

    await client.files.wait_for_processing(uploaded_file.id)

    response = await client.responses.create(
        model=payload["model"],
        input=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_audio",
                        "file_id": uploaded_file.id,
                    },
                    {
                        "type": "input_text",
                        "text": payload["prompt"],
                    },
                ],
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
                    "fileId": uploaded_file.id,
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
                "fileId": uploaded_file.id,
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
