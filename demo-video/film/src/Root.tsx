import { Composition } from 'remotion';
import { Film, filmSchemaDefaults } from './Film';
import { TOTAL } from './tokens';

export const Root: React.FC = () => (
  <Composition
    id="BurnRouteDemo"
    component={Film}
    defaultProps={filmSchemaDefaults}
    durationInFrames={TOTAL}
    fps={30}
    width={1920}
    height={1080}
  />
);
