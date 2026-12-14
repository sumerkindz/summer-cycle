import type { Input } from "./core/input";
import type { Explore } from "./rider/onfoot";
import type { ChaseCam } from "./rider/camera";
import type { RideAudio } from "./audio";
import type { Pause } from "./pause";
import type { TimeOfDay } from "./world/timeofday";

interface TouchControlDeps {
  input: Input;
  explore: Explore;
  chase: ChaseCam;
  audio: RideAudio;
  pause: Pause;
  timeOfDay: TimeOfDay;
  onFirstGesture: () => void;
}

const TOUCH_DEVICE = navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches;
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

/**
 * Touch-first controls for phones and tablets. Desktop input remains in Input/Explore unchanged.
 * Riding: left stick steers; right buttons pedal, brake and sprint.
 * Walking: the same stick becomes a camera-relative four-way movement stick; Run jogs.
 * The open right-hand surface orbits the camera without requiring pointer lock.
 */
export class TouchControls {
  private root: HTMLDivElement | null = null;
  private lookPad: HTMLDivElement | null = null;
  private stick: HTMLDivElement | null = null;
  private stickKnob: HTMLDivElement | null = null;
  private stickLabel: HTMLSpanElement | null = null;
  private drive: HTMLDivElement | null = null;
  private walkButton: HTMLButtonElement | null = null;
  private viewButton: HTMLButtonElement | null = null;
  private cameraButton: HTMLButtonElement | null = null;
  private soundButton: HTMLButtonElement | null = null;
  private runButton: HTMLButtonElement | null = null;
  private visible = false;
  private walking = false;
  private joyPointer: number | null = null;
  private joyX = 0;
  private joyY = 0;
  private lookPointer: number | null = null;
  private lookX = 0;
  private lookY = 0;
  private holdReleases = new Set<() => void>();

  constructor(private deps: TouchControlDeps) {
    if (!TOUCH_DEVICE) return;

    const style = document.createElement("style");
    style.textContent = [
      ".tc-root{position:fixed;inset:0;z-index:9;visibility:hidden;opacity:0;pointer-events:none;transition:opacity .22s ease,visibility 0s linear .22s;color:#fff8e9;font-family:Georgia,'Times New Roman',serif;user-select:none;-webkit-user-select:none}",
      ".tc-root.is-visible{visibility:visible;opacity:1;transition:opacity .22s ease}",
      ".tc-root *{box-sizing:border-box}",
      ".tc-root [hidden]{display:none!important}",
      ".tc-look{position:absolute;left:37%;right:0;top:68px;bottom:132px;pointer-events:auto;touch-action:none;overscroll-behavior:contain;background:transparent}",
      ".tc-look:after{content:'DRAG TO LOOK';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:10px;letter-spacing:.28em;color:rgba(255,248,233,.26);text-shadow:0 1px 4px rgba(18,31,32,.35);pointer-events:none;white-space:nowrap}",
      ".tc-toolbar{position:absolute;top:max(14px,env(safe-area-inset-top));right:max(16px,env(safe-area-inset-right));display:flex;flex-wrap:wrap;justify-content:flex-end;gap:7px;max-width:72vw;pointer-events:none}",
      ".tc-button{min-width:43px;height:44px;padding:0 9px;border:1px solid rgba(255,246,224,.48);border-radius:13px;background:linear-gradient(145deg,rgba(29,45,47,.82),rgba(16,28,31,.68));box-shadow:0 5px 18px rgba(10,20,20,.18),inset 0 1px rgba(255,255,255,.13);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#fff8e9;font:600 9px/1 Georgia,'Times New Roman',serif;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;pointer-events:auto;touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
      ".tc-button:active,.tc-button.pressed{transform:translateY(1px) scale(.97);background:rgba(195,139,69,.92);color:#18292b;border-color:rgba(255,245,219,.82)}",
      ".tc-button:disabled{opacity:.3;filter:saturate(.4)}",
      ".tc-button.tc-wide{min-width:58px;color:#f7dba6;border-color:rgba(231,189,119,.7)}",
      ".tc-stick{position:absolute;left:max(22px,env(safe-area-inset-left));bottom:max(22px,env(safe-area-inset-bottom));width:clamp(112px,13vw,148px);height:clamp(112px,13vw,148px);pointer-events:auto;touch-action:none}",
      ".tc-stick-base{position:absolute;inset:0;border:1px solid rgba(255,248,233,.42);border-radius:50%;background:radial-gradient(circle at 35% 28%,rgba(255,255,255,.17),rgba(20,39,40,.45) 72%);box-shadow:0 8px 26px rgba(8,18,19,.2),inset 0 1px rgba(255,255,255,.16);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}",
      ".tc-stick-base:before,.tc-stick-base:after{content:'';position:absolute;background:rgba(255,248,233,.2);border-radius:2px;left:50%;top:50%;transform:translate(-50%,-50%)}",
      ".tc-stick-base:before{width:1px;height:62%}.tc-stick-base:after{height:1px;width:62%}",
      ".tc-stick-knob{position:absolute;left:50%;top:50%;width:44%;height:44%;border:1px solid rgba(255,247,225,.78);border-radius:50%;transform:translate(-50%,-50%);background:radial-gradient(circle at 35% 28%,rgba(255,255,255,.88),rgba(225,203,164,.78) 52%,rgba(165,133,91,.9));box-shadow:0 5px 16px rgba(0,0,0,.3),inset 0 1px rgba(255,255,255,.7)}",
      ".tc-stick-label{position:absolute;left:50%;bottom:-18px;transform:translateX(-50%);font:600 9px/1 system-ui,sans-serif;letter-spacing:.2em;color:rgba(255,248,233,.62);text-shadow:0 1px 3px #172324}",
      ".tc-drive{position:absolute;right:max(24px,env(safe-area-inset-right));bottom:max(24px,env(safe-area-inset-bottom));display:flex;align-items:flex-end;gap:12px;pointer-events:none}",
      ".tc-hold{display:grid;place-items:center;border-radius:50%;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;border:1px solid rgba(255,246,224,.6);color:#fff8e9;font:600 10px/1 system-ui,sans-serif;letter-spacing:.12em;text-shadow:0 1px 3px rgba(0,0,0,.22);box-shadow:0 8px 24px rgba(8,18,19,.22),inset 0 1px rgba(255,255,255,.22);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}",
      ".tc-pedal{width:clamp(88px,9.4vw,110px);height:clamp(88px,9.4vw,110px);background:radial-gradient(circle at 32% 25%,rgba(255,240,204,.96),rgba(222,165,89,.95) 68%,rgba(164,104,52,.96));color:#243435;text-shadow:none;border-color:rgba(255,249,228,.84)}",
      ".tc-brake{width:clamp(70px,7.4vw,86px);height:clamp(70px,7.4vw,86px);background:radial-gradient(circle at 32% 25%,rgba(255,255,255,.3),rgba(39,56,58,.84) 70%)}",
      ".tc-run{position:absolute;right:max(54px,calc(env(safe-area-inset-right) + 54px));bottom:clamp(126px,14vw,154px);width:72px;height:54px;border-radius:17px;background:linear-gradient(145deg,rgba(42,64,62,.9),rgba(22,39,40,.8));pointer-events:auto}",
      ".tc-hold:active,.tc-hold.pressed{transform:scale(.95);filter:brightness(1.13)}",
      "@media(orientation:portrait){.tc-look{left:35%;top:100px;bottom:174px}.tc-toolbar{max-width:70vw;gap:6px}.tc-button{height:42px;min-width:40px;padding:0 7px;font-size:8px}.tc-stick{width:116px;height:116px;bottom:max(26px,env(safe-area-inset-bottom))}.tc-drive{right:max(18px,env(safe-area-inset-right));bottom:max(24px,env(safe-area-inset-bottom));gap:8px}.tc-pedal{width:88px;height:88px}.tc-brake{width:70px;height:70px}.tc-run{right:max(36px,calc(env(safe-area-inset-right) + 36px));bottom:clamp(120px,16vh,160px);width:68px;height:50px}}",
      "@media(max-width:680px){.tc-toolbar{max-width:76vw}.tc-look:after{font-size:8px}.tc-stick{width:104px;height:104px}.tc-drive{gap:7px}.tc-pedal{width:78px;height:78px}.tc-brake{width:64px;height:64px}.tc-run{width:62px;height:46px;bottom:116px}}",
      "@media(prefers-reduced-motion:reduce){.tc-root{transition:none}.tc-button,.tc-hold{transition:none}}",
    ].join("\n");
    document.head.appendChild(style);

    this.root = document.createElement("div");
    this.root.className = "tc-root";
    this.root.setAttribute("aria-label", "Touch controls");

    this.lookPad = document.createElement("div");
    this.lookPad.className = "tc-look";
    this.lookPad.setAttribute("aria-label", "Drag to look around");
    this.root.appendChild(this.lookPad);
    this.bindLookPad();

    const toolbar = document.createElement("div");
    toolbar.className = "tc-toolbar";
    this.root.appendChild(toolbar);

    this.walkButton = this.actionButton(toolbar, "WALK", "Get off or return to the bicycle", () => this.deps.explore.pressF(), "tc-wide");
    this.viewButton = this.actionButton(toolbar, "VIEW", "Toggle first-person and third-person view", () => this.deps.chase.toggle());
    this.cameraButton = this.actionButton(toolbar, "CAM", "Cycle cinematic camera angles", () => this.deps.chase.cycle());
    this.actionButton(toolbar, "TIME", "Change the time of day", () => this.deps.timeOfDay.cycle());
    this.actionButton(toolbar, "BELL", "Ring the bicycle bell", () => this.deps.audio.ringBell());
    this.soundButton = this.actionButton(toolbar, "SND", "Toggle ambient sound", () => this.deps.audio.toggleMute());
    this.actionButton(toolbar, "PAUSE", "Pause the ride", () => this.deps.pause.pause());

    this.stick = document.createElement("div");
    this.stick.className = "tc-stick";
    this.stick.setAttribute("role", "group");
    this.stick.setAttribute("aria-label", "Steering and movement joystick");
    const base = document.createElement("div");
    base.className = "tc-stick-base";
    this.stickKnob = document.createElement("div");
    this.stickKnob.className = "tc-stick-knob";
    this.stickLabel = document.createElement("span");
    this.stickLabel.className = "tc-stick-label";
    this.stickLabel.textContent = "STEER";
    this.stick.append(base, this.stickKnob, this.stickLabel);
    this.root.appendChild(this.stick);
    this.bindStick();

    this.drive = document.createElement("div");
    this.drive.className = "tc-drive";
    this.root.appendChild(this.drive);
    this.holdButton(this.drive, "BRAKE", "Brake", "tc-brake", () => (this.deps.input.down = true), () => (this.deps.input.down = false));
    this.holdButton(this.drive, "PEDAL", "Pedal", "tc-pedal", () => (this.deps.input.up = true), () => (this.deps.input.up = false));

    this.runButton = document.createElement("button");
    this.runButton.type = "button";
    this.runButton.className = "tc-hold tc-run";
    this.runButton.textContent = "SPRINT";
    this.runButton.setAttribute("aria-label", "Hold to sprint or run");
    this.root.appendChild(this.runButton);
    this.bindRunButton();

    document.body.appendChild(this.root);
    addEventListener("blur", this.releaseAll);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.releaseAll();
    });
  }

  update(ready: boolean): void {
    if (!this.root || !this.deps.pause) return;
    const show = ready && !this.deps.pause.paused;
    if (show !== this.visible) {
      this.visible = show;
      this.root.classList.toggle("is-visible", show);
      if (!show) this.releaseAll();
    }

    const onFoot = this.deps.explore.onFoot;
    if (onFoot !== this.walking) {
      this.resetStick();
      this.walking = onFoot;
      this.root.classList.toggle("is-walking", onFoot);
    }
    if (this.walkButton) {
      this.walkButton.textContent = onFoot ? "RIDE" : "WALK";
      this.walkButton.setAttribute("aria-label", onFoot ? "Return to the bicycle" : "Get off the bicycle");
      this.walkButton.disabled = this.deps.explore.mode !== "ride" && this.deps.explore.mode !== "walk";
    }
    if (this.viewButton) this.viewButton.disabled = onFoot || this.deps.explore.mode !== "ride";
    if (this.cameraButton) this.cameraButton.disabled = onFoot || this.deps.explore.mode !== "ride";
    if (this.drive) this.drive.hidden = onFoot;
    if (this.stickLabel) this.stickLabel.textContent = onFoot ? "MOVE" : "STEER";
    if (this.runButton) {
      this.runButton.textContent = onFoot ? "RUN" : "SPRINT";
      this.runButton.setAttribute("aria-label", onFoot ? "Hold to run" : "Hold to sprint");
    }
    if (this.soundButton) {
      this.soundButton.textContent = this.deps.audio.muted ? "MUTED" : "SND";
      this.soundButton.setAttribute("aria-label", this.deps.audio.muted ? "Unmute ambient sound" : "Mute ambient sound");
    }
  }

  private actionButton(parent: HTMLElement, label: string, title: string, action: () => void, extraClass = ""): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tc-button " + extraClass;
    button.textContent = label;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.stopPropagation();
      this.deps.onFirstGesture();
    });
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (button.disabled) return;
      this.deps.onFirstGesture();
      action();
    });
    parent.appendChild(button);
    return button;
  }

  private holdButton(parent: HTMLElement, label: string, title: string, extraClass: string, start: () => void, stop: () => void): void {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tc-hold " + extraClass;
    button.textContent = label;
    button.title = title;
    button.setAttribute("aria-label", "Hold to " + title.toLowerCase());
    let pointerId: number | null = null;
    const release = () => {
      if (pointerId === null) return;
      pointerId = null;
      button.classList.remove("pressed");
      stop();
      this.holdReleases.delete(release);
    };
    button.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointerId !== null) return;
      event.preventDefault();
      event.stopPropagation();
      this.deps.onFirstGesture();
      pointerId = event.pointerId;
      button.classList.add("pressed");
      this.holdReleases.add(release);
      start();
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        /* Pointer capture is unavailable in a few embedded browsers. */
      }
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    parent.appendChild(button);
  }

  private bindRunButton(): void {
    const button = this.runButton!;
    let pointerId: number | null = null;
    const setRun = (held: boolean) => {
      this.deps.input.sprint = held;
      this.deps.explore.setRunHeld(held);
    };
    const release = () => {
      if (pointerId === null) return;
      pointerId = null;
      button.classList.remove("pressed");
      setRun(false);
      this.holdReleases.delete(release);
    };
    button.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointerId !== null) return;
      event.preventDefault();
      event.stopPropagation();
      this.deps.onFirstGesture();
      pointerId = event.pointerId;
      button.classList.add("pressed");
      setRun(true);
      this.holdReleases.add(release);
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        /* Pointer capture is unavailable in a few embedded browsers. */
      }
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  }

  private bindStick(): void {
    const stick = this.stick!;
    stick.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (this.joyPointer !== null) return;
      event.preventDefault();
      event.stopPropagation();
      this.deps.onFirstGesture();
      this.joyPointer = event.pointerId;
      try {
        stick.setPointerCapture(event.pointerId);
      } catch {
        /* Continue with window-level pointer events when capture is unavailable. */
      }
      this.moveStick(event.clientX, event.clientY);
    });
    stick.addEventListener("pointermove", (event) => {
      if (event.pointerId !== this.joyPointer) return;
      event.preventDefault();
      this.moveStick(event.clientX, event.clientY);
    });
    const release = (event: PointerEvent) => {
      if (event.pointerId === this.joyPointer) this.resetStick();
    };
    stick.addEventListener("pointerup", release);
    stick.addEventListener("pointercancel", release);
    stick.addEventListener("lostpointercapture", release);
  }

  private moveStick(clientX: number, clientY: number): void {
    if (!this.stick || !this.stickKnob) return;
    const rect = this.stick.getBoundingClientRect();
    const max = rect.width * 0.32;
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(dx, dy);
    const scale = distance > max ? max / distance : 1;
    const px = dx * scale, py = dy * scale;
    this.stickKnob.style.transform = "translate(calc(-50% + " + px + "px), calc(-50% + " + py + "px))";
    this.joyX = clamp(dx / max, -1, 1);
    this.joyY = clamp(dy / max, -1, 1);
    const dead = 0.2;
    this.deps.input.left = this.joyX < -dead;
    this.deps.input.right = this.joyX > dead;
    if (this.deps.explore.onFoot) {
      this.deps.input.up = this.joyY < -dead;
      this.deps.input.down = this.joyY > dead;
    }
  }

  private resetStick(): void {
    if (this.joyPointer === null) return;
    this.joyPointer = null;
    this.joyX = this.joyY = 0;
    this.deps.input.left = false;
    this.deps.input.right = false;
    if (this.deps.explore.onFoot) this.deps.input.up = this.deps.input.down = false;
    if (this.stickKnob) this.stickKnob.style.transform = "translate(-50%, -50%)";
  }

  private bindLookPad(): void {
    const pad = this.lookPad!;
    pad.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (this.lookPointer !== null) return;
      event.preventDefault();
      event.stopPropagation();
      this.deps.onFirstGesture();
      this.lookPointer = event.pointerId;
      this.lookX = event.clientX;
      this.lookY = event.clientY;
      try {
        pad.setPointerCapture(event.pointerId);
      } catch {
        /* Continue with the pointer while the surface remains under the finger. */
      }
    });
    pad.addEventListener("pointermove", (event) => {
      if (event.pointerId !== this.lookPointer) return;
      event.preventDefault();
      const dx = event.clientX - this.lookX;
      const dy = event.clientY - this.lookY;
      this.lookX = event.clientX;
      this.lookY = event.clientY;
      if (this.deps.explore.onFoot) this.deps.explore.lookByTouch(dx, dy);
      else this.deps.chase.lookBy(dx, dy);
    });
    const release = (event: PointerEvent) => {
      if (event.pointerId === this.lookPointer) this.lookPointer = null;
    };
    pad.addEventListener("pointerup", release);
    pad.addEventListener("pointercancel", release);
    pad.addEventListener("lostpointercapture", release);
  }

  private releaseAll = (): void => {
    for (const release of [...this.holdReleases]) release();
    this.resetStick();
    this.deps.input.sprint = false;
    this.deps.explore.setRunHeld(false);
    this.lookPointer = null;
  };
}
