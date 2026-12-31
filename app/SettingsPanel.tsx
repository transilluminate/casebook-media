/** Reader settings, as Casebook has them. Each applies at once and is remembered on this device where it can be. */
import { updateSettings, useSettings, type Settings } from './settings.ts';

const CHOICES: { name: 'textSize' | 'spacing' | 'theme' | 'motion'; legend: string; options: [string, string][] }[] = [
  { name: 'textSize', legend: 'Text size', options: [['standard', 'Standard'], ['large', 'Large'], ['larger', 'Larger']] },
  { name: 'spacing', legend: 'Spacing', options: [['standard', 'Standard'], ['wide', 'Wide']] },
  { name: 'theme', legend: 'Theme', options: [['device', 'As this device'], ['light', 'Light'], ['dark', 'Dark']] },
  { name: 'motion', legend: 'Movement', options: [['device', 'As this device'], ['reduce', 'Less']] },
];
export function SettingsPanel() {
  const settings = useSettings();
  return (
    <div class="settings">
      {CHOICES.map(({ name, legend, options }) => (
        <fieldset key={name} class="field">
          <legend>{legend}</legend>
          <div class="field__options">
            {options.map(([value, label]) => (
              <label key={value} class="option"><input type="radio" name={name} checked={settings[name] === value} onChange={() => updateSettings({ [name]: value } as Partial<Settings>)} />{label}</label>
            ))}
          </div>
        </fieldset>
      ))}
      <label class="option"><input type="checkbox" checked={settings.shortcuts} onChange={(e) => updateSettings({ shortcuts: e.currentTarget.checked })} />Single-key shortcuts</label>
    </div>
  );
}
