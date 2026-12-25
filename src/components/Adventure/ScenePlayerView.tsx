import type { PlayerSceneData, PlayerOptionData } from '../../lib/adventure-types';
import type { AdventureModule, ModuleScene } from '../../content/modules/types';
import { PlayerVisuals } from './SceneVisuals';
import { CombatWatch } from './CombatWatch';
import { PLAYER_SCENE_HELP } from '../../content/scene-help';
import './playthrough-screen.css';

interface Props {
  playthroughId?: string;
  sceneId?: string;
  scene: PlayerSceneData;
  options: PlayerOptionData[];
  onSelectOption?: (optionId: string) => Promise<void>;
  /** Un jugador propone y el director confirma; el director, en vista de jugadores, elige directo. */
  proposing?: boolean;
  proposed?: string;
  isLoading?: boolean;
  module?: AdventureModule;
  moduleScene?: ModuleScene;
  flags?: Record<string, boolean>;
}

export const ScenePlayerView = ({ playthroughId, sceneId, scene, options, onSelectOption, proposing = false, proposed, isLoading, module, moduleScene, flags = {} }: Props) => {
  const hint = PLAYER_SCENE_HELP[scene.scene_type] ? (
    <p className="ps-hint">{PLAYER_SCENE_HELP[scene.scene_type]}</p>
  ) : null;
  const body =
    module && moduleScene ? (
      <PlayerVisuals module={module} scene={moduleScene} isDM={false} flags={flags} />
    ) : (
      scene.player_text && <p className="ps-player-text">{scene.player_text}</p>
    );
  const content = (
    <>
      {hint}
      {body}
    </>
  );

  if (scene.scene_type === 'combate') {
    return (
      <div className="ps-player-body">
        {content}
        <p className="ps-banner" role="status">
          ¡Combate! Preparen sus armas. El director dirige la pelea.
        </p>
        {playthroughId && sceneId && <CombatWatch playthroughId={playthroughId} sceneId={sceneId} />}
      </div>
    );
  }

  if (options.length === 0) {
    return (
      <div className="ps-player-body">
        {content}
        <p className="ps-end">Fin de la aventura. Gracias por jugar.</p>
      </div>
    );
  }

  if (options.length === 1 && proposing) {
    return (
      <div className="ps-player-body">
        {content}
        <p className="ps-panel-note" role="status">El director sigue la historia cuando estén listos.</p>
      </div>
    );
  }

  if (options.length === 1) {
    return (
      <div className="ps-player-body">
        {content}
        <button
          className="ps-btn ps-btn-primary"
          onClick={() => onSelectOption?.(options[0].id)}
          disabled={isLoading}
        >
          Continuar →
        </button>
      </div>
    );
  }

  return (
    <div className="ps-player-body">
      {content}
      <section className="ps-player-choices" aria-labelledby="ps-choices-title">
        <h2 id="ps-choices-title" className="ps-subtitle-player">¿Qué hacen?</h2>
        <p className="ps-panel-note">{proposing ? 'Tocá la que te guste. El director la ve y decide cuándo seguir.' : 'Elijan una opción. La aventura sigue desde ahí.'}</p>
        <div className="ps-option-list">
          {options.map((opt) => (
            <button
              key={opt.id}
              className={`ps-option ${proposed === opt.id ? 'is-proposed' : ''}`}
              aria-pressed={proposing ? proposed === opt.id : undefined}
              onClick={() => onSelectOption?.(opt.id)}
              disabled={isLoading}
            >
              <span className="ps-option-label">{opt.player_label}</span>
              {proposed === opt.id && <span className="ps-option-mine">Tu propuesta</span>}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
