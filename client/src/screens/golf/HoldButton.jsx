import React, { useEffect, useRef } from 'react';

const REPEAT_AFTER_MS = 320;
const REPEAT_EVERY_MS = 45;

/** A button that acts once per tap and keeps going while it is held down. onPress gets the number of repeats so far. */
export default function HoldButton({ onPress, disabled, ...props }) {
  const press = useRef(onPress);
  press.current = onPress;
  const timer = useRef(null);
  const release = () => {
    window.clearTimeout(timer.current);
    timer.current = null;
  };
  // A round that ends under a thumb must not carry on into the next one.
  useEffect(() => {
    if (disabled) release();
    return release;
  }, [disabled]);

  const hold = (event) => {
    if (disabled || event.button > 0) return;
    release();
    press.current(0);
    let repeats = 0;
    const repeat = () => {
      press.current(++repeats);
      timer.current = window.setTimeout(repeat, REPEAT_EVERY_MS);
    };
    timer.current = window.setTimeout(repeat, REPEAT_AFTER_MS);
  };
  // Pointers have already acted by now. Keyboards and screen readers only send the click.
  const click = (event) => { if (event.detail === 0) press.current(0); };

  return <button {...props} type="button" disabled={disabled} onPointerDown={hold} onPointerUp={release}
    onPointerLeave={release} onPointerCancel={release} onContextMenu={(event) => event.preventDefault()} onClick={click} />;
}
