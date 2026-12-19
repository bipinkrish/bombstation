import { Bomb, Smile, Trophy, Zap, type LucideIcon } from 'lucide-react';
import type { StudioTemplate } from '../../services/api';
import type { TemplateChoice } from './useModMaker';

interface TemplatePickerProps {
  templates: StudioTemplate[];
  onPick: (template?: TemplateChoice) => void;
}

const TEMPLATE_ICONS: Record<string, LucideIcon> = {
  minigame: Trophy,
  powerup: Zap,
  spaz_appearance: Smile,
};

export function TemplatePicker({ templates, onPick }: TemplatePickerProps) {
  return (
    <div className="mm-picker custom-scroll">
      <div className="mm-picker-grid">
        <button className="mm-template" onClick={() => onPick()}>
          <span className="mm-template-icon">
            <Bomb size={30} />
          </span>
          <span className="mm-template-name">Blank</span>
        </button>

        {templates.map((tpl) => {
          const Icon = TEMPLATE_ICONS[tpl.id] ?? Bomb;
          return (
            <button
              key={tpl.id}
              className="mm-template"
              onClick={() => onPick({ filename: tpl.filename, code: tpl.code })}
            >
              <span className="mm-template-icon">
                <Icon size={30} />
              </span>
              <span className="mm-template-name">{tpl.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
