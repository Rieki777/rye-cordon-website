/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Text that keeps itself, the way Our words does: what a person types is
 * saved when typing rests (about a second), when they leave the field, when
 * the page is hidden (a phone switching apps, a tab closing) and when the
 * screen goes away. Words that arrive from the other phone replace the text
 * only while nobody is typing in it here.
 *
 * `createKeeper` is the pure timing part, so it can be tested without a page.
 * `useKept` wraps it for a field, and `KeptField` and `KeptTextArea` are the
 * kit's Field and TextArea with it built in.
 */

import { useEffect, useRef, useState } from "react";
import { Field, TextArea, type FieldProps, type TextAreaProps } from "./Form";

/** How long typing rests before the words are kept. The same as Our words. */
export const KEEP_REST_MS = 900;

export type KeepState = "saving" | "saved" | "trouble" | undefined;

/** What a save answers: false or null means it was refused, anything else means it was kept. */
export type KeepResult = boolean | null | undefined | object;
export type KeepSave = (text: string) => KeepResult | Promise<KeepResult>;

export interface KeeperTimers {
  set: (f: () => void, ms: number) => unknown;
  clear: (t: unknown) => void;
}

export interface Keeper {
  /** the person typed: remember it and save when typing rests */
  write: (text: string) => void;
  /** save now if anything is waiting (on leaving the field, hiding the page, or going away) */
  flush: () => Promise<void>;
  /** true while there is typing that is not yet kept */
  readonly dirty: boolean;
  /** stop the timer without saving */
  dispose: () => void;
}

const defaultTimers: KeeperTimers = {
  set: (f, ms) => setTimeout(f, ms),
  clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
};

/** The timing of a kept text, apart from any page. */
export function createKeeper(opts: { save: KeepSave; rest?: number; onState?: (s: KeepState) => void; timers?: KeeperTimers }): Keeper {
  const rest = opts.rest ?? KEEP_REST_MS;
  const timers = opts.timers ?? defaultTimers;
  let text = "";
  let dirty = false;
  let timer: unknown = null;
  let sending: Promise<void> | null = null;

  const stop = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  const send = async (): Promise<void> => {
    stop();
    if (!dirty) return;
    // one save at a time: a second one waits, then sends whatever is newest
    if (sending) {
      await sending;
      return send();
    }
    const sent = text;
    opts.onState?.("saving");
    sending = (async () => {
      let ok = false;
      try {
        const r = await opts.save(sent);
        ok = r !== false && r !== null;
      } catch {
        ok = false;
      }
      if (ok && text === sent) dirty = false;
      opts.onState?.(ok ? "saved" : "trouble");
    })();
    try {
      await sending;
    } finally {
      sending = null;
    }
  };

  return {
    write(next) {
      text = next;
      dirty = true;
      opts.onState?.(undefined);
      stop();
      timer = timers.set(() => {
        timer = null;
        void send();
      }, rest);
    },
    flush: send,
    get dirty() {
      return dirty;
    },
    dispose: stop,
  };
}

/**
 * A field's text that keeps itself. `saved` is what the design holds now;
 * `save` sends the text (it may tidy it, and may answer false when refused).
 */
export function useKept(saved: string, save: KeepSave, rest = KEEP_REST_MS) {
  const [value, setValue] = useState(saved);
  const [state, setState] = useState<KeepState>(undefined);
  const focused = useRef(false);
  const saveRef = useRef(save);
  saveRef.current = save;
  const keeper = useRef<Keeper | null>(null);
  keeper.current ??= createKeeper({ save: (t) => saveRef.current(t), rest, onState: setState });

  // words kept from another phone arrive here, unless someone is typing in this field right now
  useEffect(() => {
    if (!focused.current && !keeper.current?.dirty) setValue(saved);
  }, [saved]);

  // a phone switching apps or a tab closing keeps what was typed
  useEffect(() => {
    const k = keeper.current!;
    const hide = () => {
      if (k.dirty) void k.flush();
    };
    const vis = () => {
      if (document.visibilityState === "hidden") hide();
    };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", vis);
      // leaving this screen keeps it too
      hide();
      k.dispose();
    };
  }, []);

  return {
    value,
    state,
    onChange: (e: { target: { value: string } }) => {
      setValue(e.target.value);
      keeper.current!.write(e.target.value);
    },
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      const k = keeper.current!;
      if (k.dirty) void k.flush();
      else setValue(saved);
    },
  };
}

const TROUBLE_LINE = "That did not save. Your words are still here.";

type KeptProps = { saved: string; onKeep: KeepSave };

/** The kit's Field, keeping itself as you type. */
export function KeptField({ saved, onKeep, error, ...rest }: KeptProps & Omit<FieldProps, "value" | "defaultValue" | "onChange" | "onBlur" | "onFocus">) {
  const k = useKept(saved, onKeep);
  return <Field {...rest} value={k.value} onChange={k.onChange} onFocus={k.onFocus} onBlur={k.onBlur} error={error ?? (k.state === "trouble" ? TROUBLE_LINE : undefined)} />;
}

/** The kit's TextArea, keeping itself as you type. */
export function KeptTextArea({ saved, onKeep, error, ...rest }: KeptProps & Omit<TextAreaProps, "value" | "defaultValue" | "onChange" | "onBlur" | "onFocus">) {
  const k = useKept(saved, onKeep);
  return <TextArea {...rest} value={k.value} onChange={k.onChange} onFocus={k.onFocus} onBlur={k.onBlur} error={error ?? (k.state === "trouble" ? TROUBLE_LINE : undefined)} />;
}
