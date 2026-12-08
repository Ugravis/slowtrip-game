import {
  Anchor,
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpToLine,
  CircleParking,
  Cog,
  Gauge,
  Lightbulb,
  Siren,
  Link,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Plane,
  PlaneLanding,
  Power,
  Rotate3d,
  RotateCcw,
  Construction,
  SwitchCamera,
  Triangle,
  Turtle,
  Unlink,
  Unlink2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { inputManager } from "@/game/input";
import { usePointerLocked } from "@/hooks/usePointerLocked";
import { useT } from "@/i18n";
import {
  activeBeacon,
  activeIgnition,
  holdKey,
  type QuickAction,
  type QuickIcon,
} from "@/state/quickActions";
import {
  closeQuickMenu,
  refreshQuickActions,
  runQuickAction,
  useQuickMenuStore,
} from "@/state/quickMenuStore";
import { isDriving } from "@/state/playerStore";
import { useVehicleStore } from "@/state/vehicleStore";
import { PincushionFrame } from "./Pincushion";
import { TireSlider, pressureAt } from "./TireSlider";
import "./QuickMenu.css";

const ICONS: Record<QuickIcon, LucideIcon> = {
  awd: Cog,
  diffLock: Lock,
  lowRange: Turtle,
  rearSteer: Rotate3d,
  rampsUp: ArrowUpToLine,
  rampsDown: ArrowDownToLine,
  strap: Link,
  unstrap: Unlink,
  couple: Link2,
  uncouple: Unlink2,
  engine: Power,
  handbrake: CircleParking,
  lights: Lightbulb,
  beacon: Siren,
  winch: Anchor,
  towBar: Triangle,
  towBarOff: Unlink2,
  view: SwitchCamera,
  upright: RotateCcw,
  getOut: LogOut,
  getIn: LogIn,
  fly: Plane,
  land: PlaneLanding,
  next: ArrowRightLeft,
  tires: Gauge,
  workMode: Construction,
  turretLock: Lock,
};

type Rect = { left: number; right: number; top: number; bottom: number };
const inside = (r: Rect, x: number, y: number): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

/** Grid columns: as many as the options, up to `max`; the panel is as wide as its widest grid. */
const columns = (count: number, max: number): CSSProperties =>
  ({ "--cols": Math.min(count, max) }) as CSSProperties;

/** Panel tilt toward the cursor, at the panel's edge, in degrees. */
const TILT_DEG = 6;
/**
 * The cursor must travel this far from where it was when the menu opened before it hovers anything, in
 * pixels: X pressed by mistake runs nothing, even with the cursor resting on an option.
 */
const ARM_PX = 18;
/** The slider grabs presses a little above and below its track, in pixels. */
const SLIDER_GRIP_PX = 6;

interface Props {
  touch: boolean;
}

/**
 * Quick actions, centered: a grid of the vehicle's mechanics, the actions that already have a key, then
 * the tire pressure slider and presets when driving. X held shows it; the mouse hovers an option (a
 * stand-in cursor while the scene holds the mouse) and letting go of X runs it. Meanwhile a click runs an
 * option at once (the menu stays), a press dragged across the mechanics runs each one it crosses, a press
 * on the slider drags it. The panel leans toward the cursor. On touch, a tap runs an option and closes,
 * a tap beside the panel cancels.
 */
export const QuickMenu = ({ touch }: Props) => {
  const open = useQuickMenuStore((s) => s.open);
  return open ? <QuickMenuGrid touch={touch} /> : null;
};

const QuickMenuGrid = ({ touch }: Props) => {
  const t = useT();
  const actions = useQuickMenuStore((s) => s.actions);
  const hovered = useQuickMenuStore((s) => s.hovered);
  const setHovered = useQuickMenuStore((s) => s.setHovered);
  const locked = usePointerLocked();
  const panelRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  // Kept across the refreshes a click brings: the stand-in cursor, where the cursor was at opening
  // (null until known), the press under way (options it ran, or the slider).
  const cursor = useRef({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  });
  const press = useRef({
    from: null as { x: number; y: number } | null,
    armed: false,
    sliding: false,
    ran: new Set<string>(),
    /** The press started on a mechanics option: dragged on, it runs the other mechanics it crosses. */
    sweeping: false,
  });
  // Read once: the menu is rebuilt on each opening.
  const driving = useRef(isDriving()).current;
  // The ignition key held by a press on the engine button: its release.
  const keyHeld = useRef<(() => void) | null>(null);
  const releaseKey = (): void => {
    keyHeld.current?.();
    keyHeld.current = null;
  };

  // The engine button follows the engine live: filled as the starter cranks, blue once it runs. The beacon's too.
  useEffect(() => {
    if (!driving) return;
    let frame = 0;
    let crank = -1;
    const tick = (): void => {
      frame = requestAnimationFrame(tick);
      const ignition = activeIgnition();
      if (ignition.on) releaseKey();
      const { actions } = useQuickMenuStore.getState();
      const shown = actions.find((a) => a.id === "engine");
      // The beacon follows the engine a step later: refreshed on its own.
      const beacon = actions.find((a) => a.id === "beacon");
      if (
        (shown && shown.on !== ignition.on) ||
        (beacon && beacon.on !== activeBeacon()?.on)
      )
        refreshQuickActions();
      const fill = ignition.on ? 0 : ignition.progress;
      if (fill === crank) return;
      crank = fill;
      panelRef.current
        ?.querySelector<HTMLElement>('[data-quick="engine"]')
        ?.style.setProperty("--crank", `${(fill * 100).toFixed(1)}%`);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      releaseKey();
    };
  }, [driving]);

  /** Leans the panel toward (x, y): a transform only, no layout. */
  const tilt = (x: number, y: number): void => {
    const panel = panelRef.current;
    if (!panel || touch) return;
    const r = panel.getBoundingClientRect();
    const nx = Math.min(
      Math.max((x - (r.left + r.right) / 2) / (r.width / 2), -1),
      1,
    );
    const ny = Math.min(
      Math.max((y - (r.top + r.bottom) / 2) / (r.height / 2), -1),
      1,
    );
    panel.style.transform = `perspective(900px) rotateX(${(-ny * TILT_DEG).toFixed(2)}deg) rotateY(${(nx * TILT_DEG).toFixed(2)}deg)`;
  };

  // Desktop: one cursor, the real one or a stand-in moved by the captured mouse, hit-tested on the
  // tiles and the slider measured flat (the lean is a few degrees).
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (touch || !panel) return;
    let tiles: { id: string; rect: Rect; enabled: boolean }[] = [];
    let slider: Rect | undefined;
    const measure = (): void => {
      const lean = panel.style.transform;
      panel.style.transform = "none";
      tiles = [...panel.querySelectorAll<HTMLElement>("[data-quick]")].map(
        (el) => ({
          id: el.dataset.quick!,
          rect: el.getBoundingClientRect(),
          enabled: !el.hasAttribute("aria-disabled"),
        }),
      );
      slider = panel
        .querySelector<HTMLElement>("[data-quick-slider]")
        ?.getBoundingClientRect();
      panel.style.transform = lean;
    };
    measure();
    const c = cursor.current;
    const p = press.current;
    const isMechanics = (id: string): boolean =>
      useQuickMenuStore.getState().actions.find((a) => a.id === id)?.group ===
      "mechanics";
    const tileAt = (): string | null =>
      tiles.find(({ rect, enabled }) => enabled && inside(rect, c.x, c.y))
        ?.id ?? null;
    const slide = (): void => {
      if (slider)
        useVehicleStore
          .getState()
          .setTirePressure(
            pressureAt((c.x - slider.left) / (slider.right - slider.left)),
          );
    };
    const moved = (): void => {
      if (cursorRef.current)
        cursorRef.current.style.transform = `translate(${c.x}px, ${c.y}px)`;
      tilt(c.x, c.y);
      if (p.sliding) return slide();
      p.from ??= { x: c.x, y: c.y };
      p.armed ||= Math.hypot(c.x - p.from.x, c.y - p.from.y) >= ARM_PX;
      if (!p.armed) return;
      const id = tileAt();
      // A press dragged across the mechanics runs each one once.
      if (p.sweeping && id && !p.ran.has(id) && isMechanics(id)) {
        p.ran.add(id);
        return runQuickAction(id);
      }
      if (id !== useQuickMenuStore.getState().hovered) setHovered(id);
    };
    if (locked) moved();
    const onDown = (e: PointerEvent): void => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      if (!locked) {
        c.x = e.clientX;
        c.y = e.clientY;
      }
      // A click is deliberate: no travel needed.
      p.armed = true;
      p.ran.clear();
      const id = tileAt();
      p.sweeping = id !== null && isMechanics(id);
      // Engine off: the key turns while the button is held (released early, the engine does not catch).
      if (id === "engine" && !activeIgnition().on) {
        p.ran.add(id);
        useQuickMenuStore.setState({ hovered: id, clicked: id });
        keyHeld.current = holdKey();
        return;
      }
      if (id) {
        p.ran.add(id);
        return runQuickAction(id);
      }
      if (
        slider &&
        inside(
          // Not spread: a DOMRect's sides are getters, a spread copies none.
          {
            left: slider.left,
            right: slider.right,
            top: slider.top - SLIDER_GRIP_PX,
            bottom: slider.bottom + SLIDER_GRIP_PX,
          },
          c.x,
          c.y,
        )
      ) {
        p.sliding = true;
        slide();
      }
    };
    const onUp = (e: PointerEvent): void => {
      if (e.button !== 0) return;
      p.sliding = false;
      p.sweeping = false;
      releaseKey();
    };
    const onMove = (e: PointerEvent): void => {
      c.x = e.clientX;
      c.y = e.clientY;
      moved();
    };
    // Captured mouse: its moves come raw (the cursor stays put), they drive the stand-in.
    if (locked)
      inputManager.pointerSink = (dx, dy) => {
        c.x = Math.min(Math.max(c.x + dx, 0), window.innerWidth);
        c.y = Math.min(Math.max(c.y + dy, 0), window.innerHeight);
        moved();
      };
    else window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("pointerup", onUp, { capture: true });
    // Measured again once the pop-in scale is over, and when the body scrolls.
    panel.addEventListener("animationend", measure);
    const body = panel.querySelector(".quick-menu__body");
    body?.addEventListener("scroll", measure, { passive: true });
    return () => {
      inputManager.pointerSink = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointerup", onUp, { capture: true });
      panel.removeEventListener("animationend", measure);
      body?.removeEventListener("scroll", measure);
    };
    // Rebuilt with the options: a click may change them (labels, greyed out).
  }, [locked, touch, setHovered, actions]);

  const tile = (a: QuickAction, small = false) => (
    <button
      key={a.id}
      type="button"
      data-quick={a.id}
      aria-disabled={a.disabled ? true : undefined}
      title={a.disabled ? t(a.disabled) : undefined}
      className={`${small ? "quick-menu__chip" : `quick-menu__tile is-${a.group}`} ${a.on ? "is-on" : ""} ${a.id === hovered ? "is-hovered" : ""} ${a.disabled ? "is-disabled" : ""}`}
      onPointerDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        if (a.disabled) return;
        // Desktop presses run through the menu's pointer handling; a click from the keyboard has no detail.
        if (!touch) return e.detail === 0 && runQuickAction(a.id);
        setHovered(a.id);
        closeQuickMenu(true);
      }}
    >
      {!small && <Icon icon={a.icon} />}
      <span className="quick-menu__text">
        <span className="quick-menu__label">{a.label(t)}</span>
        {a.disabled && <span className="quick-menu__why">{t(a.disabled)}</span>}
      </span>
      {a.key && !touch && <kbd className="quick-menu__key">{a.key}</kbd>}
    </button>
  );

  const mechanics = actions.filter((a) => a.group === "mechanics");
  const shortcuts = actions.filter((a) => a.group === "shortcuts");
  const presets = actions.filter((a) => a.group === "tires");
  const preview = presets.find((a) => a.id === hovered)?.value;
  return (
    <div
      className={`quick-menu ${touch ? "is-touch" : ""}`}
      onClick={touch ? () => closeQuickMenu(false) : undefined}
    >
      <div
        ref={panelRef}
        className="quick-menu__panel"
        role="menu"
        aria-label={t("quick.title")}
        onClick={(e) => e.stopPropagation()}
      >
        <PincushionFrame />
        <div className="quick-menu__body">
          <div className="quick-menu__title">{t("quick.title")}</div>
          {mechanics.length > 0 && (
            <>
              <div className="quick-menu__section">{t("quick.mechanics")}</div>
              <div className="quick-menu__grid" style={columns(mechanics.length, 3)}>
                {mechanics.map((a) => tile(a))}
              </div>
            </>
          )}
          {shortcuts.length > 0 && (
            <>
              <div className="quick-menu__section">{t("quick.general")}</div>
              <div
                className="quick-menu__grid quick-menu__grid--small"
                style={columns(shortcuts.length, 4)}
              >
                {shortcuts.map((a) => tile(a))}
              </div>
            </>
          )}
          {driving && presets.length > 0 && (
            <TireSlider preview={preview}>
              {presets.map((a) => tile(a, true))}
            </TireSlider>
          )}
        </div>
      </div>
      {locked && !touch && (
        <div ref={cursorRef} className="quick-menu__cursor" aria-hidden />
      )}
    </div>
  );
};

const Icon = ({ icon }: { icon: QuickIcon }) => {
  const Glyph = ICONS[icon];
  return <Glyph className="quick-menu__icon" size={16} aria-hidden />;
};
