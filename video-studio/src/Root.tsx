import { Composition, Folder, Still } from 'remotion';
import { Capa } from './Capa';
import { MODELOS } from './modelos';
import { FORMATOS } from './tema';
import { linhaDoTempo, zProjeto, type Projeto } from './tipos';
import { CamadaLegendas, Video } from './Video';

const medir = ({ props }: { props: Projeto }) => {
  const f = FORMATOS[props.formato], fps = props.fps, fim = linhaDoTempo(props).at(-1)!;
  return { width: f.w, height: f.h, fps, durationInFrames: Math.max(1, Math.round((fim.inicio + fim.duracao) * fps)) };
};
const comum = { schema: zProjeto, calculateMetadata: medir, width: 1080, height: 1920 };

/** "Video" e "Capa" recebem qualquer briefing. A pasta Modelos abre os 15 modelos já preenchidos para editar no Studio. */
export const Root: React.FC = () => {
  const padrao = zProjeto.parse(MODELOS[1]);
  return (<>
    <Composition id="Video" component={Video} {...comum} fps={30} durationInFrames={900} defaultProps={padrao} />
    <Composition id="Legendas" component={CamadaLegendas} {...comum} fps={30} durationInFrames={900} defaultProps={padrao} />
    <Still id="Capa" component={Capa} {...comum} defaultProps={padrao} />
    <Folder name="Modelos">{MODELOS.map(m => { const p = zProjeto.parse(m); return <Composition key={p.id} id={`Modelo-${p.id}`} component={Video} {...comum} fps={30} durationInFrames={900} defaultProps={p} />; })}</Folder>
  </>);
};
