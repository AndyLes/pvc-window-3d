import { Scene } from './Scene';
import { IGU } from './glazing/igu';
import './App.css';

function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>PVC Window — VEKA SOFTLINE 76 MD, single sash, tilt-and-turn</h1>
        <p>
          1000 × 1500 mm, profile depth 76 mm. Switch profile system via
          the leva panel; press <em>Demo cycle</em> to see the opening
          animation.
        </p>
      </header>
      <Scene />
      <footer className="app-footer">
        IGU: {IGU.label} ({IGU.totalThicknessMm} mm)<br />
        SHGC {IGU.shgc} - U {IGU.uValueWm2k} W/m&sup2;K - Tv {IGU.visibleTransmittance}%
      </footer>
    </div>
  );
}

export default App;
