import {
  MARKER_FLOATS,
  PHASE_BREACH,
  PHASE_DUEL,
  PHASE_RETURN,
  PHASE_SCRAMBLE,
  PHASE_SPECIAL,
} from './wasmBridge';

export interface HudLabels {
  missionCode: string;
  missionName: string;
  objectiveText: string;
  bossName: string;
  craftName: string;
  radioSender: string;
  radioText: string;
  noticeText: string;
  trackLabel: string;
  evadeWarn: string;
  orbitWarn: string;
  evacPrefix: string;
  signalLost: string;
  respawnPrefix: string;
  skipIntro: string;
  collapseText: string;
  carrierLabel: string;
  escortLabel: string;
  repairReady: string;
  repairCharging: string;
  wingOrderLabel: string;
  abilityEvade: string;
  abilityPulse: string;
  abilityMissile: string;
  shipNames: string[];
  coreLabel: string;
  relayLabel: string;
  hintText: string;
}

const PAPER = '#fbf9f5';
const AQUA = '#5ce1ff';
const SUNSET = '#ff8c3b';
const DANGER = '#ff4b3a';
const DIM = '#9ab0c7';
const INK = 'rgba(6, 13, 24, 0.72)';

export class HudOverlay {
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;

  public constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('HUD 2D context unavailable');
    this.ctx = ctx;
  }

  public resize(cssW: number, cssH: number, dpr: number): void {
    this.w = Math.max(1, cssW);
    this.h = Math.max(1, cssH);
    this.dpr = Math.min(2, dpr);
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
  }

  public clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  public draw(
    t: Float32Array,
    markers: Float32Array,
    mission: number,
    labels: HudLabels,
    isMobile: boolean,
    showHints: boolean,
  ): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);

    const W = this.w;
    const H = this.h;
    const midX = W * 0.5;
    const isShortLandscape = H <= 500 && W > H;
    const topSafe = isShortLandscape ? 48 : W <= 640 ? 104 : 68;
    const padX = isMobile ? 14 : 28;
    const phase = Math.round(t[0]);
    const score = Math.round(t[1]);
    const kills = Math.round(t[2]);
    const combo = Math.round(t[3]);
    const stock = Math.round(t[5]);
    const wave = Math.round(t[6]);
    const phaseKills = Math.round(t[7]);
    const required = Math.round(t[8]);
    const pads = Math.round(t[9]);
    const gateIndex = Math.round(t[10]);
    const time = t[11];
    const phaseTime = t[12];
    const flight = t[13];
    const shield = t[14];
    const hp = t[15];
    const maxHp = Math.max(1, t[16]);
    const speed = t[17];
    const fuel = t[19];
    const lock = t[21];
    const rollCd = t[22];
    const rollCdMax = Math.max(0.1, t[23]);
    const pulseCd = t[24];
    const pulseCdMax = Math.max(0.1, t[25]);
    const rocketCd = t[26];
    const rocketCdMax = Math.max(0.1, t[27]);
    const repairCd = t[28];
    const friendly = t[30];
    const fleetDown = Math.round(t[35]);
    const wingOrder = Math.round(t[37]);
    const kiteHp = t[39];
    const kiteDist = t[40];
    const rookHp = t[41];
    const rookDist = t[42];
    const hurt = t[43];
    const dmgDir = t[44];
    const hitMark = t[45];
    const warn = t[46];
    const credits = Math.round(t[47]);
    const blink = t[48];
    const radioT = t[50];
    const noticeT = t[52];
    const bossHp = t[55];
    const rx = (t[56] * 0.5 + 0.5) * W;
    const ry = (0.5 - t[57] * 0.5) * H;
    const assist = t[58] > 0.5;
    const collapse = t[60] > 0.5;
    const alive = t[61] > 0.5;
    const respawn = t[62];

    // Subtle top/bottom vignette gradients for HUD readability
    const topGrad = ctx.createLinearGradient(0, 0, 0, topSafe + 86);
    topGrad.addColorStop(0, 'rgba(6, 12, 22, 0.72)');
    topGrad.addColorStop(1, 'rgba(6, 12, 22, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, topSafe + 86);

    const botGrad = ctx.createLinearGradient(0, H - 150, 0, H);
    botGrad.addColorStop(0, 'rgba(6, 12, 22, 0)');
    botGrad.addColorStop(1, 'rgba(6, 12, 22, 0.72)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 150, W, 150);

    // Cinematic collapse sequence
    if (collapse) {
      ctx.fillStyle = '#03060c';
      ctx.fillRect(0, 0, W, 56);
      ctx.fillRect(0, H - 64, W, 64);
      this.shadowText(labels.bossName, padX + 8, H - 96, '700 28px ui-sans-serif, system-ui, sans-serif', PAPER, 'left');
      this.shadowText(labels.collapseText, padX + 8, H - 70, '600 14px ui-sans-serif, system-ui, sans-serif', SUNSET, 'left');
      return;
    }

    // Launch intro countdown
    if (flight < 0) {
      const barH = Math.min(48, Math.abs(flight) * 22);
      ctx.fillStyle = '#03060c';
      ctx.fillRect(0, H - barH, W, barH);
      const yBase = H - (isMobile ? 112 : 98);
      this.shadowText(`${labels.missionCode}  /  ${labels.missionName}`, padX, yBase - 24, '700 13px ui-monospace, monospace', SUNSET, 'left');
      this.shadowText(labels.objectiveText, padX, yBase + 4, '700 22px ui-sans-serif, system-ui, sans-serif', PAPER, 'left');
      const prog = Math.max(0, Math.min(1, 1 + flight / 2.4));
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(padX, yBase + 18, 190, 3);
      ctx.fillStyle = AQUA;
      ctx.fillRect(padX, yBase + 18, 190 * prog, 3);
      this.shadowText(`T - ${Math.abs(flight).toFixed(1)}`, padX + 202, yBase + 24, '600 13px ui-monospace, monospace', PAPER, 'left');
      if (!isMobile) {
        this.shadowText(labels.skipIntro, W - padX, yBase + 24, '600 12px ui-monospace, monospace', DIM, 'right');
      }
      return;
    }

    // Signal lost respawn overlay
    if (!alive) {
      this.shadowText(labels.signalLost, midX, H * 0.45, '700 36px ui-monospace, monospace', PAPER, 'center');
      this.shadowText(`${labels.respawnPrefix}  ${respawn.toFixed(1)}s`, midX, H * 0.45 + 38, '600 16px ui-sans-serif, system-ui, sans-serif', SUNSET, 'center');
      return;
    }

    // 1. Top-left Mission Objective Block
    let counter = '';
    if (phase === PHASE_SCRAMBLE) {
      counter = mission === 3 ? `${4 - pads} / 4` : `${String(phaseKills).padStart(2, '0')} / ${String(required).padStart(2, '0')}`;
    } else if (phase === PHASE_SPECIAL) {
      counter = mission === 3 ? `${6 - pads} / 6` : mission === 0 ? `${3 - pads} / 3` : `${gateIndex} / 5`;
    } else if (phase === PHASE_BREACH) {
      counter = `${pads}`;
    } else if (phase === PHASE_RETURN) {
      counter = `${Math.max(0, 26 - phaseTime).toFixed(1)}s`;
    }

    ctx.fillStyle = SUNSET;
    ctx.fillRect(padX, topSafe, 3, isMobile ? 36 : 44);
    const opHead = mission === 4 ? `AFTERBURN / WAVE ${String(wave).padStart(2, '0')}` : `${labels.missionCode} / ${labels.missionName}`;
    this.shadowText(opHead, padX + 12, topSafe + 12, `700 ${isMobile ? 11 : 12}px ui-monospace, monospace`, SUNSET, 'left');
    this.shadowText(
      `${labels.objectiveText}${counter ? `  ${counter}` : ''}`,
      padX + 12,
      topSafe + (isMobile ? 32 : 36),
      `700 ${isMobile ? 14 : 17}px ui-sans-serif, system-ui, sans-serif`,
      PAPER,
      'left',
    );

    // Mars Carrier HP bar
    if (mission === 1 && phase === PHASE_SCRAMBLE) {
      const yBar = topSafe + (isMobile ? 48 : 54);
      this.shadowText(labels.carrierLabel, padX + 12, yBar + 6, '600 11px ui-sans-serif, system-ui, sans-serif', PAPER, 'left');
      this.drawBar(padX + 76, yBar, 128, 6, friendly * 0.01, friendly < 35 ? DANGER : AQUA, 8);
    }

    // Saturn Escort Fleet 4-ship bars
    if (mission === 3 && phase < PHASE_RETURN) {
      const yBar = topSafe + (isMobile ? 48 : 54);
      this.shadowText(`${labels.escortLabel} +${((4 - fleetDown) * 1.085).toFixed(1)}/s`, padX + 12, yBar + 6, '600 11px ui-monospace, monospace', AQUA, 'left');
      for (let i = 0; i < 4; i++) {
        const fhp = t[31 + i];
        const bx = padX + 12 + i * 44;
        const col = fhp < 28 ? DANGER : fhp < 55 ? SUNSET : AQUA;
        this.drawBar(bx, yBar + 12, 38, 5, fhp * 0.01, col, 4);
      }
      const repText = repairCd > 0 ? `${labels.repairCharging} ${repairCd.toFixed(1)}s` : labels.repairReady;
      this.shadowText(repText, padX + 12, yBar + 32, '600 11px ui-monospace, monospace', repairCd > 0 ? DIM : AQUA, 'left');
    }

    // 2. Top-right Score & Timer
    const min = Math.floor(time / 60);
    const sec = Math.floor(time % 60);
    const timeStr = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    this.shadowText(String(score).padStart(8, '0'), W - padX, topSafe + 18, `700 ${isMobile ? 19 : 24}px ui-monospace, monospace`, PAPER, 'right');
    this.shadowText(`KILLS ${String(kills).padStart(2, '0')}  /  ${timeStr}`, W - padX, topSafe + (isMobile ? 35 : 40), `600 ${isMobile ? 11 : 12}px ui-monospace, monospace`, DIM, 'right');

    // 3. Top-center Boss Core HP bar
    if (phase === PHASE_DUEL && pads > 0) {
      const bw = Math.min(280, W * 0.42);
      const centerTop = Math.max(topSafe, 112);
      this.shadowText(`${labels.bossName}  /  ${labels.coreLabel}`, midX, centerTop + 12, '700 12px ui-monospace, monospace', PAPER, 'center');
      this.drawBar(midX - bw * 0.5, centerTop + 20, bw, 6, bossHp, SUNSET, 10);
    }

    // 4. Radio Comms Banner
    if (radioT > 0 && labels.radioText) {
      const rw = Math.min(W - 32, Math.max(240, labels.radioText.length * 10 + 48));
      const rxBox = midX - rw * 0.5;
      const centerTop = Math.max(topSafe, 112);
      const yFinal = isMobile
        ? topSafe + (phase === PHASE_DUEL ? 164 : 152)
        : centerTop + (phase === PHASE_DUEL ? 38 : 2);
      if (!isMobile || H >= 640) {
        ctx.fillStyle = INK;
        ctx.fillRect(rxBox, yFinal, rw, 44);
        ctx.fillStyle = AQUA;
        ctx.fillRect(rxBox, yFinal, 3, 44);
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.fillStyle = AQUA;
        ctx.textAlign = 'left';
        ctx.fillText(labels.radioSender, rxBox + 12, yFinal + 15);
        ctx.font = '500 13px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = PAPER;
        ctx.fillText(labels.radioText, rxBox + 12, yFinal + 34, rw - 20);
      }
    }

    // 5. Projected World Markers & Radar Blips
    const radarR = isMobile ? (isShortLandscape ? 32 : 42) : 56;
    const radarX = isMobile ? W - radarR - 14 : padX + radarR + 6;
    const radarY = isMobile ? topSafe + (isShortLandscape ? 72 : 98) : H - radarR - 26;

    // Radar circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(radarX, radarY, radarR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6, 13, 24, 0.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 249, 245, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(radarX, radarY, radarR * 0.52, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 249, 245, 0.18)';
    ctx.stroke();
    // Forward FOV cone
    ctx.strokeStyle = 'rgba(92, 225, 255, 0.35)';
    ctx.beginPath();
    ctx.moveTo(radarX, radarY);
    ctx.lineTo(radarX - radarR * 0.62, radarY - radarR * 0.74);
    ctx.moveTo(radarX, radarY);
    ctx.lineTo(radarX + radarR * 0.62, radarY - radarR * 0.74);
    ctx.stroke();
    // Player triangle
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.moveTo(radarX, radarY - 5);
    ctx.lineTo(radarX - 4, radarY + 4);
    ctx.lineTo(radarX + 4, radarY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    let selScreenX = 0;
    let selScreenY = 0;
    let selRad = 0;
    let hasSelOnScreen = false;

    for (let i = 0; i + MARKER_FLOATS - 1 < markers.length; i += MARKER_FLOATS) {
      const kind = Math.round(markers[i]);
      const sx = markers[i + 1];
      const sy = markers[i + 2];
      const vis = markers[i + 3] > 0.5;
      const dist = markers[i + 4];
      const hpR = markers[i + 5];
      const rad = markers[i + 6];
      const sub = Math.round(markers[i + 7]);
      const flag = markers[i + 8];
      const modelId = Math.round(markers[i + 9]);

      if (kind === 7) {
        // Radar blip
        const bx = radarX + sx * (radarR - 5);
        const by = radarY + sy * (radarR - 5);
        ctx.fillStyle = sub === 0 ? AQUA : sub === 2 ? SUNSET : DANGER;
        const sz = flag > 0.5 || sub === 2 ? 4.5 : 2.6;
        ctx.fillRect(bx - sz * 0.5, by - sz * 0.5, sz, sz);
        if (flag > 0.5) {
          this.drawDiamond(bx, by, 5.5, PAPER, 1.3);
        }
        continue;
      }

      const px = (sx * 0.5 + 0.5) * W;
      const py = (0.5 - sy * 0.5) * H;

      if (kind === 0) {
        // Selected Target
        if (!vis) {
          this.drawPointer(px, py, midX, H * 0.5, sub === 1 ? SUNSET : AQUA);
          continue;
        }
        hasSelOnScreen = true;
        selScreenX = px;
        selScreenY = py;
        selRad = Math.min(rad * (isMobile ? 0.72 : 0.85), 68);
        const hi = flag > 0.98 ? SUNSET : PAPER;
        this.drawBrackets(px, py, selRad, 10, hi);
        if (flag > 0.02) {
          ctx.beginPath();
          ctx.arc(px, py, selRad + 6, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * flag);
          ctx.strokeStyle = hi;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        this.drawBar(px - selRad, py - selRad - 10, selRad * 2, 4, hpR, DANGER, 1);
        const name = modelId === 15 ? (phase === PHASE_DUEL ? labels.coreLabel : labels.relayLabel) : (labels.shipNames[modelId] || 'HOSTILE');
        this.shadowText(name, px, py - selRad - 16, '700 11px ui-monospace, monospace', PAPER, 'center');
        const outOfRange = modelId === 15 && dist > 1720;
        this.shadowText(`${Math.round(dist)} m`, px, py + selRad + 18, '600 12px ui-monospace, monospace', outOfRange ? DANGER : hi, 'center');
      } else if (kind === 1 && hasSelOnScreen) {
        // Lead indicator
        const dx = px - selScreenX;
        const dy = py - selScreenY;
        const l = Math.hypot(dx, dy);
        const hi = flag > 0.98 ? SUNSET : PAPER;
        if (l > selRad + 10) {
          ctx.strokeStyle = 'rgba(251, 249, 245, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(selScreenX + (dx / l) * selRad, selScreenY + (dy / l) * selRad);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
        ctx.strokeStyle = hi;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (kind === 2) {
        this.drawDiamond(px, py, 11, SUNSET, 1.8);
      } else if (kind === 3) {
        ctx.strokeStyle = 'rgba(255, 75, 58, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px - 5, py - 11);
        ctx.lineTo(px, py - 7);
        ctx.lineTo(px + 5, py - 11);
        ctx.stroke();
      } else if (kind === 4 || kind === 5) {
        this.shadowText(kind === 4 ? '02 KITE' : '03 ROOK', px, py - 18, '700 10px ui-monospace, monospace', AQUA, 'center');
      } else if (kind === 6) {
        if (!vis) {
          this.drawPointer(px, py, midX, H * 0.5, sub === 1 ? SUNSET : AQUA);
        } else {
          this.drawDiamond(px, py, 16, sub === 1 ? SUNSET : AQUA, 2.2);
          const wpLabel = sub === 1 ? `${labels.evacPrefix} ${Math.round(dist)} / 1800 m` : `${Math.round(dist)} m`;
          this.shadowText(wpLabel, px, py + 32, '700 12px ui-monospace, monospace', PAPER, 'center');
        }
      }
    }

    // 6. Center Aiming Reticle, Shield Arc (left), Boost Fuel Arc (right)
    const arcR = isMobile ? 54 : 74;
    ctx.save();
    for (const side of [-1, 1]) {
      const th = side > 0 ? 0 : Math.PI;
      ctx.beginPath();
      ctx.arc(rx, ry, arcR, th - 0.54, th + 0.54);
      ctx.strokeStyle = 'rgba(251, 249, 245, 0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      const ratio = side > 0 ? fuel : shield * 0.01;
      const start = th + 0.54 * side;
      const end = th + side * (0.54 - 1.08 * Math.max(0, Math.min(1, ratio)));
      ctx.beginPath();
      ctx.arc(rx, ry, arcR, Math.min(start, end), Math.max(start, end));
      ctx.strokeStyle = side > 0 ? 'rgba(251, 249, 245, 0.85)' : AQUA;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      // Crosshair ticks
      ctx.beginPath();
      ctx.moveTo(rx + side * 9, ry);
      ctx.lineTo(rx + side * 20, ry);
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = PAPER;
    ctx.fillRect(rx - 1.5, ry - 1.5, 3, 3);
    ctx.beginPath();
    ctx.moveTo(rx, ry - 16);
    ctx.lineTo(rx, ry - 10);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    if (assist) {
      this.shadowText(labels.trackLabel, rx, ry + arcR * 0.82, '700 11px ui-monospace, monospace', AQUA, 'center');
    }

    if (hitMark > 0) {
      const a = Math.min(1, hitMark * 7);
      ctx.strokeStyle = `rgba(255, 140, 59, ${a})`;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) {
        const ang = Math.PI * 0.25 + i * Math.PI * 0.5;
        ctx.beginPath();
        ctx.moveTo(rx + Math.cos(ang) * 7, ry + Math.sin(ang) * 7);
        ctx.lineTo(rx + Math.cos(ang) * 14, ry + Math.sin(ang) * 14);
        ctx.stroke();
      }
    }

    if (hurt > 0) {
      const a = Math.min(1, hurt * 1.8);
      ctx.beginPath();
      ctx.arc(rx, ry, arcR + 48, dmgDir - 1.92, dmgDir - 1.22);
      ctx.strokeStyle = `rgba(255, 75, 58, ${a})`;
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    ctx.restore();

    // 7. Alerts, Score Popups & Notices
    if (warn > 0.02 && phase !== PHASE_RETURN) {
      const wText = phase === PHASE_BREACH || phase === PHASE_DUEL ? labels.evadeWarn : labels.orbitWarn;
      this.shadowText(wText, midX, H * 0.3, '700 18px ui-monospace, monospace', DANGER, 'center');
    }
    if (blink > 0 && noticeT <= 0 && credits > 0) {
      const a = Math.min(1, blink * 2);
      ctx.save();
      ctx.globalAlpha = a;
      this.shadowText(`+ ${credits}   x${Math.min(5, Math.max(1, combo))}`, midX, ry - 86, '700 16px ui-monospace, monospace', SUNSET, 'center');
      ctx.restore();
    }
    if (noticeT > 0 && labels.noticeText) {
      const a = Math.min(1, noticeT * 2);
      const noticeY = isShortLandscape
        ? topSafe + 58
        : isMobile
          ? Math.max(H * 0.3, topSafe + (radioT > 0 && H >= 640 ? 216 : 162))
          : Math.max(H * 0.24, 198);
      ctx.save();
      ctx.globalAlpha = a;
      this.shadowText(labels.noticeText, midX, noticeY, `700 ${isShortLandscape ? 16 : isMobile ? 19 : 24}px ui-monospace, monospace`, PAPER, 'center');
      ctx.restore();
    }

    // 8. Bottom Telemetry Strip (Ship HP/Shield/Speed/Wingmen/Abilities)
    if (!isMobile) {
      const sx = radarX + radarR + 22;
      const sy = H - 88;
      this.shadowText(labels.craftName, sx, sy, '700 14px ui-monospace, monospace', PAPER, 'left');
      this.shadowText(`RES ${String(stock).padStart(2, '0')}`, sx + 186, sy, '600 12px ui-monospace, monospace', DIM, 'right');
      this.drawBar(sx, sy + 12, 186, 6, shield * 0.01, AQUA, 10);
      this.drawBar(sx, sy + 23, 186, 8, hp / maxHp, hp < maxHp * 0.34 ? DANGER : PAPER, 1);
      this.shadowText(`${String(Math.round(speed)).padStart(3, '0')}`, sx, sy + 56, '700 24px ui-monospace, monospace', PAPER, 'left');
      this.shadowText('M/S', sx + 54, sy + 56, '600 11px ui-monospace, monospace', DIM, 'left');
      this.shadowText(`HP ${String(Math.ceil(hp)).padStart(3, '0')}`, sx + 186, sy + 56, '600 13px ui-monospace, monospace', PAPER, 'right');

      // Wingmen status above radar
      if (wingOrder > 0) {
        const wy = radarY - radarR - 66;
        ctx.fillStyle = INK;
        ctx.fillRect(padX, wy, 206, 56);
        ctx.fillStyle = AQUA;
        ctx.fillRect(padX, wy, 3, 56);
        this.shadowText(`FLIGHT / ${labels.wingOrderLabel}`, padX + 10, wy + 15, '700 11px ui-monospace, monospace', AQUA, 'left');
        this.drawWingRow(padX + 10, wy + 31, 'KITE', kiteHp, kiteDist);
        this.drawWingRow(padX + 10, wy + 47, 'ROOK', rookHp, rookDist);
      }

      // Bottom-right Ability Rings (Q Evade, E Pulse, RMB Missile)
      const abil = [
        { key: 'Q', name: labels.abilityEvade, cd: rollCd, max: rollCdMax, ready: rollCd <= 0 },
        { key: 'E', name: labels.abilityPulse, cd: pulseCd, max: pulseCdMax, ready: pulseCd <= 0 },
        { key: 'RMB', name: labels.abilityMissile, cd: rocketCd, max: rocketCdMax, ready: rocketCd <= 0 && lock >= 0.98 },
      ];
      abil.forEach((ab, idx) => {
        const ax = W - padX - 208 + idx * 82;
        const ay = H - 62;
        const col = ab.cd > 0 ? DIM : idx === 2 && lock >= 0.98 ? SUNSET : PAPER;
        ctx.beginPath();
        ctx.arc(ax, ay, 24, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 249, 245, 0.24)';
        ctx.lineWidth = 2;
        ctx.stroke();
        const prog = Math.max(0, Math.min(1, 1 - ab.cd / ab.max));
        ctx.beginPath();
        ctx.arc(ax, ay, 24, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * prog);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        this.shadowText(ab.cd > 0 ? ab.cd.toFixed(1) : ab.key, ax, ay + 5, '700 12px ui-monospace, monospace', col, 'center');
        this.shadowText(ab.name, ax, ay + 40, '600 11px ui-sans-serif, system-ui, sans-serif', col, 'center');
      });

      if (showHints && labels.hintText) {
        this.shadowText(labels.hintText, midX, H - 18, '500 12px ui-sans-serif, system-ui, sans-serif', 'rgba(251, 249, 245, 0.85)', 'center');
      }
    } else {
      // Compact mobile status strip at top-center below header so bottom stays 100% clear for thumb controls
      const barW = Math.min(156, W * 0.42);
      const bx = padX;
      const by = topSafe + (mission === 1 || mission === 3 ? 96 : 48);
      this.drawBar(bx, by, barW, 5, shield * 0.01, AQUA, 8);
      this.drawBar(bx, by + 8, barW, 6, hp / maxHp, hp < maxHp * 0.34 ? DANGER : PAPER, 1);
      this.shadowText(`${Math.round(speed)} M/S  ·  HP ${Math.ceil(hp)}  ·  RES ${stock}`, bx, by + 26, '600 11px ui-monospace, monospace', PAPER, 'left');
    }
  }

  private drawWingRow(x: number, y: number, name: string, hpVal: number, dist: number): void {
    const alive = hpVal > 0;
    this.shadowText(name, x, y, '600 10px ui-monospace, monospace', PAPER, 'left');
    this.drawBar(x + 42, y - 6, 76, 4, alive ? hpVal : 0, alive && hpVal > 0.3 ? AQUA : SUNSET, 4);
    this.shadowText(alive ? `${Math.round(dist)}m` : `+${Math.abs(hpVal).toFixed(1)}s`, x + 184, y, '600 10px ui-monospace, monospace', alive ? PAPER : SUNSET, 'right');
  }

  private drawBar(x: number, y: number, w: number, h: number, ratio: number, color: string, segs: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6, 13, 24, 0.78)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, ratio)), h);
    if (segs > 1) {
      ctx.fillStyle = 'rgba(6, 13, 24, 0.82)';
      for (let i = 1; i < segs; i++) {
        ctx.fillRect(x + (w * i) / segs, y, 1.5, h);
      }
    }
  }

  private drawBrackets(x: number, y: number, r: number, len: number, color: string): void {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = x + sx * r;
        const cy = y + sy * r;
        ctx.beginPath();
        ctx.moveTo(cx - sx * len, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy - sy * len);
        ctx.stroke();
      }
    }
  }

  private drawDiamond(x: number, y: number, r: number, color: string, lw: number): void {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.stroke();
  }

  private drawPointer(x: number, y: number, midX: number, midY: number, color: string): void {
    const ctx = this.ctx;
    const dx = x - midX;
    const dy = y - midY;
    const l = Math.max(0.001, Math.hypot(dx, dy));
    const nx = dx / l;
    const ny = dy / l;
    const qx = -ny;
    const qy = nx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + nx * 9, y + ny * 9);
    ctx.lineTo(x - nx * 8 - qx * 7, y - ny * 8 - qy * 7);
    ctx.lineTo(x - nx * 8 + qx * 7, y - ny * 8 + qy * 7);
    ctx.closePath();
    ctx.fill();
  }

  private shadowText(text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign): void {
    const ctx = this.ctx;
    ctx.font = font;
    ctx.textAlign = align;
    ctx.fillStyle = 'rgba(4, 9, 18, 0.85)';
    ctx.fillText(text, x + 1.2, y + 1.4);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
}
