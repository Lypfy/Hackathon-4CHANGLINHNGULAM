from ...schemas import ScanResult

RULES = (
    (("otp", "mật khẩu"), "Có nhắc tới mã OTP hoặc mật khẩu."),
    (("chuyển tiền", "chuyển khoản", "đặt cọc"), "Có yêu cầu liên quan đến chuyển tiền."),
    (("gấp", "ngay lập tức", "trong 5 phút"), "Nội dung có dấu hiệu thúc giục."),
)


def assess(text: str) -> ScanResult:
    normalized = text.casefold()
    signals = [
        reason for phrases, reason in RULES if any(phrase in normalized for phrase in phrases)
    ]

    if len(signals) >= 2:
        return ScanResult(
            risk="red",
            signals=signals,
            action="Tạm dừng thao tác và gọi người thân hoặc bên liên quan qua số bạn đã biết.",
        )
    if signals:
        return ScanResult(
            risk="yellow",
            signals=signals,
            action="Kiểm tra thêm thông tin người gửi và nội dung yêu cầu.",
        )
    return ScanResult(
        risk="green",
        signals=[],
        action="Chưa thấy dấu hiệu từ các luật hiện có. Hãy xác minh yêu cầu bất thường.",
    )
