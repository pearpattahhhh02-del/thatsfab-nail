export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, message: "Method not allowed" });
  }

  try {
    const { imageBase64, amount } = req.body || {};
    const apiKey = process.env.EASYSLIP_API_KEY;

    if (!apiKey) {
      return res.status(500).json({ ok: false, message: "Missing EASYSLIP_API_KEY" });
    }

    if (!imageBase64) {
      return res.status(400).json({ ok: false, message: "Missing slip image" });
    }

    const cleanBase64 = String(imageBase64).replace(/^data:image\/\w+;base64,/, "");

    const response = await fetch("https://developer.easyslip.com/api/v1/verify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        base64: cleanBase64,
      }),
    });

    const data = await response.json();

    if (!response.ok || data?.status !== 200) {
      return res.status(400).json({
        ok: false,
        message: data?.message || "ตรวจสลิปไม่สำเร็จ",
        raw: data,
      });
    }

    const slipAmount = Number(data?.data?.amount?.amount ?? 0);
    const expectedAmount = Number(amount ?? 0);

    if (expectedAmount > 0 && slipAmount < expectedAmount) {
      return res.status(400).json({
        ok: false,
        message: `ยอดโอนไม่ครบ (ตรวจพบ ${slipAmount}฿ ต้องโอน ${expectedAmount}฿)`,
      });
    }

    return res.status(200).json({
      ok: true,
      amount: slipAmount,
      transRef: data?.data?.transRef || "",
      date: data?.data?.date || "",
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      message: err?.message || "เกิดข้อผิดพลาดในการเชื่อมต่อ EasySlip",
    });
  }
}
