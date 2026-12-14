export const artRatio = 210 / 297;

export function sampleArtwork() {
  const canvas = document.createElement('canvas');
  canvas.width = 1050;
  canvas.height = 1485;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#211e1a';
  ctx.font = '500 16px IBM Plex Mono, monospace';
  ctx.letterSpacing = '3px';
  ctx.fillText('FORMROOM', 66, 83);
  ctx.textAlign = 'right';
  ctx.fillText('STUDY  /  001', 984, 83);
  ctx.textAlign = 'left';
  ctx.letterSpacing = '0px';
  ctx.fillRect(66, 104, 918, 2);
  ctx.font = '500 149px DM Sans, Arial, sans-serif';
  ctx.letterSpacing = '-9px';
  ctx.fillText('Forms of', 64, 288);
  ctx.fillText('Matter.', 64, 425);
  ctx.letterSpacing = '0px';

  // An original print made from a family of offset rings.
  ctx.save();
  ctx.translate(533, 866);
  ctx.rotate(-0.54);
  const tones = ['#d04424', '#dd4e28', '#e4572d', '#eb6134', '#ee6d3d', '#f37844'];
  for (let ring = 0; ring < 29; ring += 1) {
    const progress = ring / 28;
    ctx.strokeStyle = tones[Math.min(tones.length - 1, Math.floor(progress * tones.length))];
    ctx.lineWidth = 7.7 - progress * 2.4;
    ctx.beginPath();
    ctx.ellipse(-46 + progress * 148, -18 - 24 * Math.sin(progress * Math.PI), 362 - 330 * progress, 298 - 270 * progress, 0.05 + progress * 0.20, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#211e1a';
  ctx.fillRect(66, 1305, 918, 2);
  ctx.font = '500 17px IBM Plex Mono, monospace';
  ctx.letterSpacing = '1.1px';
  ctx.fillText('SURFACE STUDIES', 66, 1345);
  ctx.fillText('PAPER / A4 / 210 × 297 MM', 66, 1374);
  ctx.textAlign = 'right';
  ctx.fillText('FIG. 01', 984, 1345);
  return canvas;
}
