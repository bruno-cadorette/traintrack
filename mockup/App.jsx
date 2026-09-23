const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accentColor": "#627c91",
  "tileSize": 1,
  "fontFamily": "DIN 1451"
}/*EDITMODE-END*/;
const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{
  "accentColor": { "kind": "color" },
  "tileSize": { "kind": "number", "min": 0.9, "max": 1.08, "step": 0.02 },
  "fontFamily": { "kind": "enum", "options": ["DIN 1451", "Arial, sans-serif", "Georgia, serif"] }
}/*TWEAK-SCHEMA-END*/;

function App() {
  const [selected, setSelected] = React.useState(null);
  const [tiles, setTiles] = React.useState({});
  const [hint, setHint] = React.useState(false);
  const [level, setLevel] = React.useState(4);
  const [toast, setToast] = React.useState("");
  const init = [
    ['x','x','x','x','?','?'],
    ['x','x','x','x','?','?'],
    ['?','x','x','x','?','x'],
    ['?','x','x','x','x','?'],
    ['?','?','?','?','?','?'],
    ['x','x','?','x','?','x']
  ];
  const clueTop = [3,1,2,1,6,4], clueLeft = [2,2,2,3,5,3];
  const key = (r,c) => `${r}-${c}`;
  const rotate = (r,c) => {
    if (init[r][c] === 'x') return;
    const id = key(r,c);
    setTiles(current => ({...current, [id]: ((current[id] ?? -1) + 1) % 4}));
  };
  const notify = (message) => { setToast(message); window.setTimeout(() => setToast(''), 1800); };
  const rail = (r,c) => {
    const fixed = init[r][c] === '?';
    const id = key(r,c);
    const hasTile = Object.prototype.hasOwnProperty.call(tiles, id);
    const orientation = hasTile ? tiles[id] : ((r + c) % 2 ? 0 : 1);
    if (fixed && !hasTile) return <span className="unknown">?</span>;
    return <svg className="track" viewBox="0 0 64 64" aria-hidden="true">
      {orientation % 2 === 0 ? <><path d="M32 0V64"/><path className="rail2" d="M40 0V64"/><path className="ties" d="M24 5h24M24 21h24M24 37h24M24 53h24"/></> : <><path d="M0 32H64"/><path className="rail2" d="M0 40H64"/><path className="ties" d="M5 24v24M21 24v24M37 24v24M53 24v24"/></>}
    </svg>;
  };
  return <main className="app" style={{'--rail-accent': 'var(--ocd-tweak-accent-color, #627c91)', '--tile-scale': 'var(--ocd-tweak-tile-size, 1)', '--game-font': 'var(--ocd-tweak-font-family, DIN 1451)'}}>
    <style>{`
    .clue-number { background:#e8dfc3; border:1px solid #fffdf8; box-shadow:inset 0 0 0 1px rgba(255,255,255,.45); display:grid; place-items:center; font-family:var(--game-font),sans-serif; font-size:clamp(25px,7vw,34px); font-weight:700; color:#25282a; }
    .train-corner { background:#e8dfc3; border:1px solid #fffdf8; display:grid; place-items:center; }
    .train-corner svg { width:68%; height:68%; }

      *{box-sizing:border-box} body{margin:0;background:#f8f6f0;color:#302c36;font-family:'DIN 1451', 'Bahnschrift Condensed', 'Arial Narrow', sans-serif;font-stretch:condensed;font-variant-numeric:tabular-nums} .app,.app button,.app input{font-family:'DIN 1451', 'Bahnschrift Condensed', 'Arial Narrow', sans-serif} .level strong{font-family:'DIN 1451', 'Bahnschrift Condensed', 'Arial Narrow', sans-serif!important;font-size:25px!important;font-weight:800!important;letter-spacing:.035em!important;text-transform:uppercase}.level span,.top-clues,.side-clues,.tool{font-family:'DIN 1451', 'Bahnschrift Condensed', 'Arial Narrow', sans-serif!important;font-variant-numeric:tabular-nums;letter-spacing:.025em} .round{font-family:'DIN 1451', 'Bahnschrift Condensed', 'Arial Narrow', sans-serif!important} .level strong,.top-clues,.side-clues,.tool,.round{font-family:'DIN 1451', 'Bahnschrift Condensed', 'Arial Narrow', sans-serif} button{font:inherit;cursor:pointer} .app{--ink:#283831;--muted:#77796d;--line:#65695b;min-height:100vh;background:#f1eee8;display:flex;justify-content:center;padding:26px 14px 30px}.phone{width:min(100%,430px);position:relative;display:flex;flex-direction:column;align-items:center;--clue-gutter:clamp(40px,12vw,48px)}.topbar{width:100%;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin:4px 0 0}.round{width:48px;height:48px;border:1px solid #ded9cd;background:#faf8f2;border-radius:50%;color:#3e5047;box-shadow:0 2px 2px #ded9cd;display:grid;place-items:center;font-size:22px}.round:first-child{justify-self:start}.actions{justify-self:end;display:flex;gap:8px}.level{text-align:center;line-height:1.2}.level strong{font-size:21px;font-weight:750}.level span{display:block;color:#77796d;font-size:15px;font-weight:650;margin-top:5px}.board-wrap{width:100%;margin-top:56px}.top-clues{display:grid;grid-template-columns:var(--clue-gutter) repeat(6,minmax(0,1fr));grid-template-rows:clamp(38px,10vw,48px);text-align:center;font-size:18px;font-weight:750;background:#fffefb;border:1px solid #777b70;border-bottom:0;border-radius:5px 5px 0 0;overflow:hidden;position:relative;isolation:isolate}.top-clues .train-corner{grid-column:1;grid-row:1;min-width:0;min-height:0;padding:3px;background:#e8dfc3;display:grid;place-items:center;border-right:1px solid #fffdf8;border-bottom:1px solid #fffdf8}.top-clues .clue-number{grid-row:1;min-width:0;min-height:0;margin:0;background:#e8dfc3;border:0;border-right:1px solid #fffdf8;border-bottom:1px solid #fffdf8;display:grid;place-items:center;position:relative;z-index:1}.top-clues .clue-number:nth-child(2){grid-column:2}.top-clues .clue-number:nth-child(3){grid-column:3}.top-clues .clue-number:nth-child(4){grid-column:4}.top-clues .clue-number:nth-child(5){grid-column:5}.top-clues .clue-number:nth-child(6){grid-column:6}.top-clues .clue-number:nth-child(7){grid-column:7}.top-clues:after{content:'';position:absolute;z-index:0;left:var(--clue-gutter);right:0;top:0;bottom:0;pointer-events:none;background:repeating-linear-gradient(to right,transparent 0,transparent calc(100%/6 - 1px),#c3bdae calc(100%/6 - 1px),#c3bdae calc(100%/6));opacity:.75}.top-clues span{z-index:1}.top-clues .train-corner svg{display:block;width:100%;height:100%;max-width:36px;max-height:36px}.side-clues span{background:#e8dfc3;border-right:1px solid #fffdf8;background-image:linear-gradient(to right,transparent calc(var(--clue-gutter) - 1px),#c3bdae calc(var(--clue-gutter) - 1px),#c3bdae var(--clue-gutter),transparent var(--clue-gutter))}.board{background-image:linear-gradient(to right,transparent calc(100%/6 - 1px),#c3bdae calc(100%/6 - 1px),#c3bdae calc(100%/6)),linear-gradient(to bottom,transparent calc(100%/6 - 1px),#c3bdae calc(100%/6 - 1px),#c3bdae calc(100%/6));background-size:calc(100%/6) 100%,100% calc(100%/6)}.clues-grid{display:grid;grid-template-columns:var(--clue-gutter) minmax(0,1fr);align-items:stretch;gap:0}.side-clues{display:grid;grid-template-rows:repeat(6,minmax(0,1fr));align-items:stretch;text-align:center;font-size:18px;font-weight:750;padding:0;background:#fffefb!important;border:1px solid #777b70;border-right:0;border-radius:5px 0 0 5px;overflow:hidden;min-height:0}.side-clues span{height:auto;min-height:0;display:grid;place-items:center;border-bottom:1px solid #fffdf8;position:relative;line-height:1;background:#e8dfc3}.side-clues span:last-child{border-bottom:0}.green{color:#52805e}.slate{color:#8a7863}.board{aspect-ratio:1;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));grid-template-rows:repeat(6,minmax(0,1fr));border:2px solid #777b70;border-radius:0 0 5px 0;overflow:hidden;background:#fffefb!important;box-shadow:0 2px 3px #d9d3c8;position:relative}.board:before{content:none}.cell{position:relative;min-width:0;min-height:0;border-right:1px solid #c3bdae;border-bottom:1px solid #c3bdae;background-color:#fffefb!important;display:grid;place-items:center;padding:2px;background-image:none!important}.cell:nth-child(6n){border-right:0}.cell:nth-last-child(-n+6){border-bottom:0}.cell.blocked,.cell.active{background-color:#fffefb!important;background-image:none!important}.cell button{position:absolute;inset:0;border:0;background:transparent;padding:0;display:grid;place-items:center}.cell button:focus-visible{outline:3px solid #d17e42;outline-offset:-4px;z-index:2}.cross{color:#88877d;font-size:41px;font-weight:350;line-height:1}.track{width:100%;height:100%;overflow:visible}.track path{stroke:var(--rail-accent);stroke-width:6;fill:none;stroke-linecap:round}.track .rail2{stroke:#c47754;stroke-width:3}.track .ties{stroke:#8c9b6c;stroke-width:7;stroke-linecap:round}.unknown{font-size:23px;font-weight:800;color:#ad6243;text-shadow:0 2px 4px #e3c6ad}.bottom-tools{display:flex;gap:64px;margin-top:100px;align-items:center}.tool{position:relative;width:72px;height:72px;border-radius:50%;border:1px solid #e2dccf;background:#fffdf8;box-shadow:0 2px 4px #d9d3c8;display:grid;place-items:center;color:#a04e37}.tool svg{width:44px;height:44px}.badge{position:absolute;right:-3px;top:-4px;background:#65845f;border:2px solid white;color:white;font-size:13px;font-weight:750;border-radius:50%;width:25px;height:25px;display:grid;place-items:center}.bulb{font-size:37px;filter:drop-shadow(0 1px 1px #b78316)}.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:#35483e;color:white;padding:11px 16px;border-radius:12px;font-size:14px;box-shadow:0 5px 20px #26394c33;z-index:3}.x-icon{font-size:23px;font-weight:500}.@media(max-width:380px){.board-wrap{margin-top:43px}.bottom-tools{margin-top:72px;gap:52px}.round{width:44px;height:44px}}
    `}</style>
    <div className="phone">
      <header className="topbar">
        <button className="round" aria-label="Retour" onClick={()=>notify('Retour au choix des niveaux')}><span aria-hidden="true">←</span></button>
        <div className="level"><strong>Niveau {level}</strong><span>6×6</span></div>
        <div className="actions"><button className="round" aria-label="Aide" onClick={()=>setHint(!hint)}>?</button><button className="round" aria-label="Paramètres" onClick={()=>notify('Paramètres du puzzle')}>⚙</button></div>
      </header>
      <section className="board-wrap" aria-label="Puzzle ferroviaire niveau 4">
        <div className="top-clues"><span className="train-corner" role="img" aria-label="Train en noir et blanc"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M16 13h31a5 5 0 0 1 5 5v28H12V18a5 5 0 0 1 4-5Z" fill="#fffdf8" stroke="#302f2d" strokeWidth="3"/><path d="M19 19h10v11H19zm15 0h10v11H34z" fill="#fffdf8" stroke="#302f2d" strokeWidth="2"/><path d="M12 38h40M19 46l-5 7m33-7 5 7M20 37v8m22-8v8" fill="none" stroke="#302f2d" strokeWidth="3" strokeLinecap="round"/><circle cx="22" cy="47" r="4" fill="#302f2d"/><circle cx="42" cy="47" r="4" fill="#302f2d"/><path d="M23 8h14m-10 0v5" stroke="#302f2d" strokeWidth="3" strokeLinecap="round"/></svg></span>{clueTop.map((n,i)=><span key={i} className={`clue-number ${i===3||i===5?'slate':'green'}`}>{n}</span>)}</div>
        <div className="clues-grid"><div className="side-clues">{clueLeft.map((n,i)=><span key={i} className={`clue-number ${i===4||i===5?'slate':'green'}`}>{n}</span>)}</div>
          <div className="board" role="grid" aria-label="Grille 6 par 6">
            {init.flatMap((row,r)=>row.map((cell,c)=>{
              const blocked=cell==='x';
              return <div className={`cell ${blocked?'blocked':''} ${selected===key(r,c)?'active':''}`} role="gridcell" key={key(r,c)}>
                <button aria-label={`Ligne ${r+1}, colonne ${c+1}${blocked?', case interdite':', placer ou orienter un rail'}`} disabled={blocked} onClick={()=>{setSelected(key(r,c));rotate(r,c)}}>
                  {blocked ? <span className="cross" aria-hidden="true">×</span> : rail(r,c)}
                </button>
              </div>
            }))}
          </div>
        </div>
      </section>
      <nav className="bottom-tools" aria-label="Outils du puzzle">
        <button className="tool" aria-label="Afficher un indice" onClick={()=>{setHint(!hint);notify(hint?'Indice masqué':'Indice : relie les rails sans branche morte')}}>
          <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 17h38M5 31h38M14 7v34M34 7v34" fill="none" stroke="var(--rail-accent)" strokeWidth="4"/><path d="M9 11h30M9 37h30" fill="none" stroke="#8c9b6c" strokeWidth="4" strokeLinecap="round"/><text x="20" y="28" fill="#ad6243" fontSize="17" fontWeight="800">?</text></svg>
        </button>
        <button className="tool" aria-label="Réinitialiser la grille" onClick={()=>{setTiles({});setSelected(null);notify('Grille réinitialisée')}}><span className="bulb" aria-hidden="true">💡</span><span className="badge">5</span></button>
        <button className="tool" aria-label="Effacer la dernière pièce" onClick={()=>{if(selected){setTiles(current=>{const next={...current};delete next[selected];return next});setSelected(null);notify('Pièce effacée')}else notify('Sélectionnez une case à effacer')}}><span className="x-icon" aria-hidden="true">×</span></button>
      </nav>
      {hint && <div className="toast" role="status">Indice : construis un trajet continu sans branche morte.</div>}
      {toast && !hint && <div className="toast" role="status">{toast}</div>}
    </div>
  </main>;
}
ReactDOM.createRoot(document.getElementById('root')).render(<App />);