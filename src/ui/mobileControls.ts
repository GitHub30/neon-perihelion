export interface TouchFlightState {
  yawAxis: number;   // -1..1
  pitchAxis: number; // -1..1
  fire: boolean;
  secondary: boolean;
  chase: boolean;
  boost: boolean;
  evadeOnce: boolean;
  pulseOnce: boolean;
  cycleOnce: boolean;
  repairOnce: boolean;
  wingOrder: number; // 0 none, 1..3 triggered
}

export interface MobileControlLabels {
  fire: string;
  track: string;
  missile: string;
  boost: string;
  evade: string;
  pulse: string;
  target: string;
  repair: string;
  wing1: string;
  wing2: string;
  wing3: string;
}

export class MobileControls {
  public readonly state: TouchFlightState = {
    yawAxis: 0,
    pitchAxis: 0,
    fire: false,
    secondary: false,
    chase: false,
    boost: false,
    evadeOnce: false,
    pulseOnce: false,
    cycleOnce: false,
    repairOnce: false,
    wingOrder: 0,
  };

  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickEl: HTMLElement;
  private puckEl: HTMLElement;
  private repairBtn: HTMLButtonElement;
  private missileBtn: HTMLButtonElement;
  private evadeBtn: HTMLButtonElement;
  private pulseBtn: HTMLButtonElement;
  private wingBtns: HTMLButtonElement[] = [];

  public constructor(private root: HTMLElement) {
    this.root.innerHTML = `
      <div class="touch-left">
        <div class="touch-wing-row" role="group" aria-label="Wingman orders">
          <button type="button" class="touch-chip" data-wing="1" aria-label="Wingman Formation">1</button>
          <button type="button" class="touch-chip" data-wing="2" aria-label="Wingman Focus">2</button>
          <button type="button" class="touch-chip" data-wing="3" aria-label="Wingman Cover">3</button>
          <button type="button" class="touch-chip touch-chip-repair" data-action="repair" hidden aria-label="Repair Fleet">R</button>
        </div>
        <div class="touch-stick-zone" id="touch-stick" role="application" aria-label="Flight Stick">
          <div class="touch-stick-ring">
            <div class="touch-stick-cross"></div>
            <div class="touch-stick-puck" id="touch-stick-puck"></div>
          </div>
        </div>
      </div>
      <div class="touch-right" role="group" aria-label="Combat controls">
        <div class="touch-util-row">
          <button type="button" class="touch-btn touch-btn-sm" data-action="cycle" aria-label="Next Target">TGT</button>
          <button type="button" class="touch-btn touch-btn-sm" data-action="evade" aria-label="Evade Roll">EVADE</button>
          <button type="button" class="touch-btn touch-btn-sm" data-action="pulse" aria-label="EMP Pulse">PULSE</button>
        </div>
        <div class="touch-combat-cluster">
          <button type="button" class="touch-btn touch-btn-track" data-hold="chase" aria-label="Auto Track">TRACK</button>
          <button type="button" class="touch-btn touch-btn-boost" data-hold="boost" aria-label="Boost">BOOST</button>
          <button type="button" class="touch-btn touch-btn-missile" data-hold="secondary" aria-label="Homing Missiles">MSL</button>
          <button type="button" class="touch-btn touch-btn-fire" data-hold="fire" aria-label="Fire Cannons">FIRE</button>
        </div>
      </div>
    `;

    this.stickEl = this.root.querySelector('#touch-stick')!;
    this.puckEl = this.root.querySelector('#touch-stick-puck')!;
    this.repairBtn = this.root.querySelector('[data-action="repair"]')!;
    this.missileBtn = this.root.querySelector('[data-hold="secondary"]')!;
    this.evadeBtn = this.root.querySelector('[data-action="evade"]')!;
    this.pulseBtn = this.root.querySelector('[data-action="pulse"]')!;
    this.wingBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wing]'));

    this.bindEvents();
  }

  public setLabels(l: MobileControlLabels): void {
    const set = (sel: string, txt: string) => {
      const el = this.root.querySelector(sel);
      if (el) {
        el.textContent = txt;
        el.setAttribute('aria-label', txt);
      }
    };
    set('[data-hold="fire"]', l.fire);
    set('[data-hold="chase"]', l.track);
    set('[data-hold="secondary"]', l.missile);
    set('[data-hold="boost"]', l.boost);
    set('[data-action="evade"]', l.evade);
    set('[data-action="pulse"]', l.pulse);
    set('[data-action="cycle"]', l.target);
    set('[data-action="repair"]', l.repair);
    set('[data-wing="1"]', l.wing1);
    set('[data-wing="2"]', l.wing2);
    set('[data-wing="3"]', l.wing3);
  }

  public updateTelemetry(mission: number, lock: number, rollCd: number, pulseCd: number, repairCd: number, wingOrder: number): void {
    this.repairBtn.hidden = mission !== 3;
    this.repairBtn.classList.toggle('is-cooling', repairCd > 0);
    this.missileBtn.classList.toggle('is-locked', lock >= 0.98);
    this.evadeBtn.classList.toggle('is-cooling', rollCd > 0);
    this.pulseBtn.classList.toggle('is-cooling', pulseCd > 0);
    this.wingBtns.forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.wing) === wingOrder);
    });
  }

  public reset(): void {
    this.stickPointerId = null;
    this.state.yawAxis = 0;
    this.state.pitchAxis = 0;
    this.state.fire = false;
    this.state.secondary = false;
    this.state.chase = false;
    this.state.boost = false;
    this.state.evadeOnce = false;
    this.state.pulseOnce = false;
    this.state.cycleOnce = false;
    this.state.repairOnce = false;
    this.state.wingOrder = 0;
    this.puckEl.style.transform = 'translate3d(0px, 0px, 0px)';
    this.root.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
  }

  private bindEvents(): void {
    const maxR = 44;

    this.stickEl.addEventListener('pointerdown', (e) => {
      if (this.stickPointerId !== null) return;
      e.preventDefault();
      this.stickPointerId = e.pointerId;
      this.stickEl.setPointerCapture(e.pointerId);
      const rect = this.stickEl.getBoundingClientRect();
      this.stickOriginX = rect.left + rect.width * 0.5;
      this.stickOriginY = rect.top + rect.height * 0.5;
      this.updateStick(e.clientX, e.clientY, maxR);
    });

    this.stickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY, maxR);
    });

    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.state.yawAxis = 0;
      this.state.pitchAxis = 0;
      this.puckEl.style.transform = 'translate3d(0px, 0px, 0px)';
    };
    this.stickEl.addEventListener('pointerup', endStick);
    this.stickEl.addEventListener('pointercancel', endStick);

    // Hold buttons (multi-touch isolated)
    this.root.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach((btn) => {
      const key = btn.dataset.hold as 'fire' | 'secondary' | 'chase' | 'boost';
      const activeIds = new Set<number>();
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        activeIds.add(e.pointerId);
        this.state[key] = true;
        btn.classList.add('is-pressed');
      });
      const release = (e: PointerEvent) => {
        activeIds.delete(e.pointerId);
        if (activeIds.size === 0) {
          this.state[key] = false;
          btn.classList.remove('is-pressed');
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });

    // One-shot action buttons
    this.root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      const action = btn.dataset.action;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        if (action === 'evade') this.state.evadeOnce = true;
        if (action === 'pulse') this.state.pulseOnce = true;
        if (action === 'cycle') this.state.cycleOnce = true;
        if (action === 'repair') this.state.repairOnce = true;
      });
      const up = () => btn.classList.remove('is-pressed');
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    });

    // Wingman order chips
    this.wingBtns.forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.state.wingOrder = Number(btn.dataset.wing || '0');
      });
    });
  }

  private updateStick(cx: number, cy: number, maxR: number): void {
    let dx = cx - this.stickOriginX;
    let dy = cy - this.stickOriginY;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    this.puckEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
    const nx = dx / maxR;
    const ny = -dy / maxR; // up on stick = pitch up
    const dz = 0.1;
    this.state.yawAxis = Math.abs(nx) < dz ? 0 : (Math.sign(nx) * (Math.abs(nx) - dz)) / (1 - dz);
    this.state.pitchAxis = Math.abs(ny) < dz ? 0 : (Math.sign(ny) * (Math.abs(ny) - dz)) / (1 - dz);
  }
}
