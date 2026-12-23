import type { SheetWords } from '../copySheet';
import { UiIcon } from '../icons';

export type Device = 'desktop' | 'phone';

/** The pupil's screen: a computer or a phone. */
export function Devices({ words, device, onDevice }: { words: SheetWords['look']; device: Device; onDevice: (device: Device) => void }) {
  return (
    <div className="sh-few kl-devices" role="group" aria-label={words.device}>
      {(['desktop', 'phone'] as const).map((one) => (
        <button key={one} type="button" aria-pressed={device === one} onClick={() => onDevice(one)}>
          <UiIcon name={one} />
          {words.devices[one]}
        </button>
      ))}
    </div>
  );
}
