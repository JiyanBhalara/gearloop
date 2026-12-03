import qrcode from 'qrcode-generator';

// The pickup pass: a QR code that opens the order page, as an SVG string (no image files, no extra service).
export function orderQrSvg(url) {
  const qr = qrcode(0, 'M'); // type 0 = pick the smallest size that fits
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
}
