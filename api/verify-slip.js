export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, message: "Method not allowed" });
  }

  const { imageBase64, amount } = req.body || {};
  const apiKey = process.env.EASYSLIP_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ ok: false, message: "Missing EASYSLIP_API_KEY" });
  }

  if (!imageBase64 || typeof imageBase64 !== "string") {
    return res.status(400).json({ ok: false, message: "Missing slip image" });
  }

  const cleanedBase64 = imageBase64.replace(/^data:image\/[^;]+;base64,/i, "").trim();
  if (!cleanedBase64 || cleanedBase64.length < 100) {
    return res.status(400).json({ ok: false, message: "Invalid image data" });
  }

  try {
    const response = await fetch("https://developer.easyslip.com/api/v1/verify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image: cleanedBase64,
        amount: Number(amount) || undefined,
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.status !== 200) {
      return res.status(400).json({
        ok: false,
        message: result?.message || "invalid image",
      });
    }

    return res.status(200).json({
      ok: true,
      amount: result?.data?.amount?.amount,
      transRef: result?.data?.transRef,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: "Verify service error" });
  }
}
