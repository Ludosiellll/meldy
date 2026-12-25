import { useId, type CSSProperties, type ReactNode } from 'react';

/** A setting with its name over it. */
export function Setting({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="kl-set" role="group" aria-labelledby={id}>
      <p className="kl-name" id={id}>{name}</p>
      {children}
    </div>
  );
}

/** One of a few, in words: the letters, the corners, the way through the test. */
export function Few<Value extends string>({ name, values, value, onPick, styles }: {
  name: string;
  /** In the order they stand. */
  values: Readonly<Record<Value, string>>;
  value: Value;
  onPick: (value: Value) => void;
  styles?: Readonly<Record<Value, CSSProperties>>;
}) {
  return (
    <Setting name={name}>
      <div className="sh-few" data-fill="">
        {(Object.entries(values) as Array<[Value, string]>).map(([one, words]) => (
          <button key={one} type="button" aria-pressed={one === value} style={styles?.[one]} onClick={() => onPick(one)}>{words}</button>
        ))}
      </div>
    </Setting>
  );
}
