from typing import Literal

from pydantic import BaseModel, Field, field_validator


class ScanRequest(BaseModel):
    text: str = Field(min_length=1, max_length=3000)

    @field_validator("text")
    @classmethod
    def reject_blank_text(cls, value: str) -> str:
        content = value.strip()
        if not content:
            raise ValueError("Nội dung quét không được để trống.")
        return content


class ScanResult(BaseModel):
    risk: Literal["green", "yellow", "red"]
    signals: list[str]
    action: str
