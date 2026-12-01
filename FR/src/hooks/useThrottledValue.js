import { useEffect, useRef, useState } from 'react';

/**
 * Returns `value`, but updates what is shown at most once every `intervalMs`.
 * The newest value received during the wait is the one shown when it ends.
 * When there is nothing to show yet (`hasData(value)` false at mount), the first
 * real value appears immediately instead of after a full interval.
 */
export function useThrottledValue(value, intervalMs, hasData = Boolean) {
  const [shown, setShown] = useState(value);
  const latestRef = useRef(value);
  const [mountedAt] = useState(() => Date.now());
  const lastShownAtRef = useRef(hasData(value) ? mountedAt : 0);
  const timerRef = useRef(null);
  const hasDataRef = useRef(hasData);

  useEffect(() => {
    latestRef.current = value;
    hasDataRef.current = hasData;
    if (timerRef.current) return; // an update is already scheduled; it will use the latest value

    const wait = Math.max(0, intervalMs - (Date.now() - lastShownAtRef.current));
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      // Start the interval only once real data is on screen
      if (hasDataRef.current(latestRef.current)) lastShownAtRef.current = Date.now();
      setShown(latestRef.current);
    }, wait);
  }, [value, intervalMs, hasData]);

  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    },
    []
  );

  return shown;
}
