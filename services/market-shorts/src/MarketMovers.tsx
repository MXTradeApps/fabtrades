import React from 'react';
import {AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, interpolateColors, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Backdrop, CardArt, Chart, Header, useCount, usePop} from './parts';
import {C, FONT, FPS, Mover, SAFE, Week, layout, pct, round$, usd} from './types';

const color = (m: Mover) => (m.new >= m.old ? C.up : C.down);
const signed = (n: number) => (n > 0 ? '+' : '') + Math.round(n) + '%';
/** Last part of "Set · Rarity · Finish". */
const finish = (printing: string) => printing.split(' · ').pop() ?? printing;

/**
 * One slide's content. Only this fades and slides between slides; the title bar, date,
 * slide dots and background glow live outside it and stay on screen.
 */
const Scene: React.FC<{dur: number; fadeIn?: boolean; fadeOut?: boolean; children: React.ReactNode}> = ({dur, fadeIn = true, fadeOut = true, children}) => {
  const frame = useCurrentFrame();
  const inn = fadeIn ? interpolate(frame, [0, 10], [0, 1], {extrapolateRight: 'clamp'}) : 1;
  const out = fadeOut ? interpolate(frame, [dur - 7, dur], [1, 0], {extrapolateLeft: 'clamp'}) : 1;
  return <AbsoluteFill style={{opacity: Math.min(inn, out), transform: `translateY(${(1 - inn) * 70 - (1 - out) * 30}px)`, fontFamily: FONT, color: C.text}}>{children}</AbsoluteFill>;
};

/**
 * Opening card and thumbnail: Flesh and Blood logo, FAB Trades logo top right, card art,
 * and your own words in big outlined type over the card.
 */
const Thumbnail: React.FC<{w: Week; dur: number}> = ({w, dur}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = w.thumbnail!;
  const m = w.cards[Math.min(t.card ?? 0, w.cards.length - 1)];
  const hi = t.highlight ?? t.lines.length - 1;
  const logoIn = spring({frame: frame - 2, fps, config: {damping: 14, mass: 0.6}});
  const shake = frame > 4 && frame < 14 ? Math.sin(frame * 2.4) * (14 - frame) * 0.8 : 0;
  return (
    <Scene dur={dur} fadeIn={false}>
      <div style={{position: 'absolute', inset: 0, transform: `translate(${shake}px, ${shake * 0.6}px)`}}>
        <div style={{position: 'absolute', top: SAFE.top + 10, left: 260, width: 560, height: 215, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: logoIn, transform: `translateY(${(1 - logoIn) * -40}px)`}}>
          {w.fabLogo ? (
            <Img src={staticFile(w.fabLogo)} style={{width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 14px 30px rgba(0,0,0,.6))'}} />
          ) : (
            <div>
              <div style={{fontSize: 74, fontWeight: 900, letterSpacing: 3, lineHeight: 1, whiteSpace: 'nowrap'}}>FLESH AND BLOOD</div>
              <div style={{fontSize: 40, fontWeight: 700, letterSpacing: 14, color: C.accent, marginTop: 14, borderTop: `3px solid ${C.accent}`, paddingTop: 12, display: 'inline-block'}}>MARKET MOVERS</div>
            </div>
          )}
        </div>
        <Img src={staticFile('icon.png')} style={{position: 'absolute', top: SAFE.top + 10, right: 60, width: 110, height: 110, borderRadius: 24, boxShadow: '0 16px 40px rgba(0,0,0,.6)', transform: `scale(${logoIn})`}} />
        <div style={{position: 'absolute', top: 430, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
          <CardArt m={m} width={720} from={2.2} />
        </div>
        <div style={{position: 'absolute', top: 430, left: 30, right: 30, height: 1005, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6}}>
          {t.lines.map((line, i) => {
            const pop = spring({frame: frame - 5 - i * 5, fps, config: {damping: 10, mass: 0.6}});
            const size = Math.min(170, 730 / (0.7 * Math.max(line.length, 4))); // keeps the widest line inside the frame
            return (
              <div key={i} style={{
                fontSize: size, fontWeight: 900, fontStyle: 'italic', lineHeight: 1.02, letterSpacing: -2, textTransform: t.keepCase ? 'none' : 'uppercase', whiteSpace: 'nowrap',
                color: i === hi ? C.accentText : '#FFFFFF',
                WebkitTextStroke: `${Math.round(size * 0.12)}px #17110D`, paintOrder: 'stroke fill',
                textShadow: '0 14px 0 rgba(0,0,0,.55), 0 26px 50px rgba(0,0,0,.7)',
                opacity: Math.min(1, pop * 3), transform: `scale(${interpolate(pop, [0, 1], [2.2, 1])}) rotate(-3deg)`,
              }}>{line}</div>
            );
          })}
        </div>
      </div>
    </Scene>
  );
};

/** Second opening screen: what the video is about, with every card's art in a row. */
const Intro: React.FC<{w: Week; dur: number}> = ({w, dur}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = w.intro!;
  const subIn = usePop(6 + t.lines.length * 5);
  const n = w.cards.length;
  const gap = 16;
  const artW = Math.min(180, Math.floor((756 - gap * (n - 1)) / n));
  return (
    <Scene dur={dur}>
      <div style={{position: 'absolute', top: 300, left: 60, right: 60, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4}}>
        {t.lines.map((line, i) => {
          const pop = spring({frame: frame - 2 - i * 5, fps, config: {damping: 11, mass: 0.6}});
          const size = Math.min(185, 880 / (0.66 * Math.max(line.length, 4)));
          const col = /gain|ris|winner/i.test(line) ? C.up : /los|fall|drop/i.test(line) ? C.down : C.text;
          return (
            <div key={i} style={{fontSize: size, fontWeight: 900, lineHeight: 1.04, letterSpacing: -3, textTransform: 'uppercase', whiteSpace: 'nowrap', color: col, textShadow: '0 12px 50px rgba(0,0,0,.8)', opacity: Math.min(1, pop * 3), transform: `scale(${interpolate(pop, [0, 1], [1.8, 1])})`}}>{line}</div>
          );
        })}
      </div>
      {t.sub ? (
        <div style={{position: 'absolute', top: 925, left: 60, right: 60, textAlign: 'center', opacity: subIn, transform: `translateY(${(1 - subIn) * 40}px)`}}>
          <span style={{display: 'inline-block', padding: '18px 38px', borderRadius: 26, background: C.panel, border: `2px solid ${C.line}`, fontSize: 50, fontWeight: 800}}>{t.sub}</span>
        </div>
      ) : null}
      <div style={{position: 'absolute', top: 1110, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap}}>
        {w.cards.map((m, i) => (
          <div key={i} style={{borderBottom: `8px solid ${color(m)}`, paddingBottom: 14}}><CardArt m={m} width={artW} delay={14 + i * 4} from={1.4} /></div>
        ))}
      </div>
    </Scene>
  );
};

/** 0 to 3.5s. The number is on screen inside the first half second. */
const Hook: React.FC<{w: Week; dur: number}> = ({w, dur}) => {
  const frame = useCurrentFrame();
  const m = w.cards[0];
  const last = w.cards[w.cards.length - 1];
  const p = pct(m);
  const slam = usePop(3, 9);
  const n = useCount(0, p, 3, 22);
  const line = w.hook?.line ?? `This ${round$(m.old)} card just ${p >= 0 ? 'jumped' : 'dropped'}`;
  const sub = w.hook?.sub ?? (last !== m ? `and ${last.name.replace(/\s*\(.*\)$/, '')} ${pct(last) >= 0 ? 'gained' : 'lost'} ${Math.abs(pct(last))}%` : '');
  const subIn = usePop(48);
  const shake = frame > 3 && frame < 12 ? Math.sin(frame * 2.4) * (12 - frame) : 0;
  return (
    <AbsoluteFill style={{fontFamily: FONT, color: C.text, transform: `translate(${shake}px, ${shake * 0.6}px)`, opacity: interpolate(frame, [dur - 7, dur], [1, 0], {extrapolateLeft: 'clamp'})}}>
      <div style={{position: 'absolute', top: SAFE.top, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
        <CardArt m={m} width={500} from={2.6} />
      </div>
      <div style={{position: 'absolute', top: 915, left: 0, right: 0, textAlign: 'center'}}>
        <div style={{fontSize: 58, fontWeight: 800, textShadow: '0 6px 30px #000', opacity: slam}}>{line}</div>
        <div style={{fontSize: 270, fontWeight: 900, lineHeight: 0.95, letterSpacing: -10, color: color(m), textShadow: '0 12px 60px rgba(0,0,0,.85)', transform: `scale(${interpolate(slam, [0, 1], [2.4, 1])})`, opacity: Math.min(1, slam * 3)}}>
          {signed(n)}
        </div>
        <div style={{fontSize: 44, fontWeight: 700, color: C.dim, marginTop: 6, opacity: slam}}>{m.name} · {usd(m.old)} → {usd(m.new)}</div>
      </div>
      {sub ? (
        <div style={{position: 'absolute', top: 1345, left: 70, right: 150, textAlign: 'center', opacity: subIn, transform: `translateY(${(1 - subIn) * 60}px)`}}>
          <span style={{display: 'inline-block', padding: '18px 34px', borderRadius: 26, background: C.panel, border: `2px solid ${C.line}`, fontSize: 42, fontWeight: 700}}>
            {sub.split(/(\d+%)/).map((t, i) => (/\d+%/.test(t) ? <span key={i} style={{color: color(last)}}>{t}</span> : t))}
          </span>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/** One big number that slams in when it is said: "68 / COPIES SOLD YESTERDAY". */
const Stat: React.FC<{value: number; label: string; prefix?: string; suffix?: string; color: string}> = ({value, label, prefix = '', suffix = '', color: col}) => {
  const frame = useCurrentFrame();
  const slam = usePop(0, 9);
  const n = useCount(0, value, 2, 16);
  const labelIn = usePop(7);
  const shake = frame < 10 ? Math.sin(frame * 2.6) * (10 - frame) * 0.9 : 0;
  const ring = interpolate(frame, [0, 22], [0, 1], {extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `translate(${shake}px, ${shake * 0.5}px)`}}>
      <div style={{position: 'absolute', width: 300, height: 300, borderRadius: '50%', border: `10px solid ${col}`, opacity: (1 - ring) * 0.7, transform: `scale(${0.4 + ring * 2.4})`}} />
      <div style={{fontSize: 250, fontWeight: 900, lineHeight: 0.92, letterSpacing: -8, color: col, fontVariantNumeric: 'tabular-nums', textShadow: '0 14px 60px rgba(0,0,0,.85)', opacity: Math.min(1, slam * 3), transform: `scale(${interpolate(slam, [0, 1], [2.6, 1])})`}}>{prefix}{Math.round(n)}{suffix}</div>
      <div style={{fontSize: 50, fontWeight: 800, letterSpacing: 4, textTransform: 'uppercase', whiteSpace: 'nowrap', marginTop: 10, opacity: labelIn, transform: `translateY(${(1 - labelIn) * 30}px)`}}>{label}</div>
    </div>
  );
};

/** The old price, struck through. */
const Was: React.FC<{old: number; size: number}> = ({old, size}) => (
  <span style={{fontSize: size, fontWeight: 700, color: C.faint, textDecoration: 'line-through', textDecorationThickness: Math.max(3, size / 12), fontVariantNumeric: 'tabular-nums'}}>{usd(old)}</span>
);

/** One card: art pops in, the percent slams, the price counts, the line draws itself, and each stat lands when it is said. */
const CardScene: React.FC<{w: Week; i: number; dur: number; from: number}> = ({w, i, dur, from}) => {
  const frame = useCurrentFrame();
  const m = w.cards[i];
  const col = color(m);
  const p = pct(m);
  const tagIn = usePop(2);
  const n = useCount(0, p, 10, 26);
  const price = useCount(m.old, m.new, 14, 34);
  const pctIn = usePop(8, 9);
  const nameIn = usePop(14);
  const whyIn = usePop(70);
  const also = m.also ?? {printing: '', old: 1, new: 1};
  const n2 = useCount(0, Math.round(((also.new - also.old) / also.old) * 100), 22, 26);
  const price2 = useCount(also.old, also.new, 26, 34);
  const alsoIn = usePop(18);
  const shake = frame > 8 && frame < 18 ? Math.sin(frame * 2.4) * (18 - frame) * 0.7 : 0;
  // Stats, in the order they are said. Each one stays until the next, or the end of the slide.
  const stats = (m.stats ?? []).map((s) => ({...s, f: s.at === undefined ? 75 : Math.max(20, Math.round(s.at * FPS) - from)})).sort((a, b) => a.f - b.f);
  const first = stats[0]?.f ?? 1e9;
  const dim = interpolate(frame, [first - 4, first + 6], [1, 0.12], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const pctSize = signed(p).length > 4 ? 150 : 180;
  return (
    <Scene dur={dur}>
      <div style={{position: 'absolute', top: 285, left: 70, fontSize: 44, fontWeight: 800, letterSpacing: 3, color: col, opacity: tagIn, transform: `translateX(${(1 - tagIn) * -80}px)`}}>
        {p >= 0 ? '▲' : '▼'} {m.tag}
      </div>
      <div style={{position: 'absolute', top: 370, left: 70}}><CardArt m={m} width={400} delay={2} from={1.5} /></div>
      {m.also ? (
        // Two printings of the same card, stacked: finish, percent, old price struck through and the price now.
        <div style={{position: 'absolute', top: 362, left: 510, right: 30}}>
          {[{label: finish(m.printing), old: m.old, pc: n, now: price, c: col, pop: pctIn}, {label: finish(m.also.printing), old: m.also.old, pc: n2, now: price2, c: m.also.new >= m.also.old ? C.up : C.down, pop: alsoIn}].map((r, k) => (
            <div key={k} style={{marginTop: k ? 30 : 0, paddingTop: k ? 26 : 0, borderTop: k ? `2px solid ${C.line}` : 'none', opacity: k ? alsoIn : 1}}>
              <div style={{fontSize: 30, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase', color: C.dim}}>{r.label}</div>
              <div style={{fontSize: 124, fontWeight: 900, lineHeight: 1.02, letterSpacing: -5, color: r.c, transformOrigin: 'left center', transform: `scale(${interpolate(r.pop, [0, 1], [1.6, 1])})`}}>{signed(r.pc)}</div>
              <div style={{display: 'flex', alignItems: 'baseline', gap: 18, marginTop: 4}}>
                <Was old={r.old} size={40} />
                <span style={{fontSize: 70, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1}}>{usd(r.now)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{position: 'absolute', top: 400, left: 510, right: 30, transform: `translate(${shake}px, ${shake * 0.5}px)`}}>
          <div style={{fontSize: pctSize, fontWeight: 900, lineHeight: 1, letterSpacing: -7, color: col, transformOrigin: 'left center', transform: `scale(${interpolate(pctIn, [0, 1], [1.9, 1])})`, opacity: Math.min(1, pctIn * 3)}}>{signed(n)}</div>
          <div style={{fontSize: 112, fontWeight: 800, marginTop: 34, fontVariantNumeric: 'tabular-nums', lineHeight: 1}}>{usd(price)}</div>
          <div style={{marginTop: 18}}><Was old={m.old} size={56} /></div>
        </div>
      )}
      <div style={{position: 'absolute', top: 962, left: 70, right: 70, opacity: nameIn, transform: `translateY(${(1 - nameIn) * 40}px)`}}>
        <div style={{fontSize: m.name.length > 26 ? 54 : 64, fontWeight: 800, lineHeight: 1.08, whiteSpace: 'nowrap'}}>{m.name}</div>
        {m.also ? null : <div style={{fontSize: 34, fontWeight: 600, color: C.dim, marginTop: 8}}>{finish(m.printing)}</div>}
      </div>
      <div style={{position: 'absolute', top: m.also?.series ? 1130 : 1110, left: 70, opacity: dim}}>
        <Chart series={m.series} color={col} delay={24} w={SAFE.rail - 70} h={m.why ? 200 : m.also?.series ? 270 : 290} days={w.period?.days} recent={w.period?.recent} series2={m.also?.series} legend={m.also ? [finish(m.printing), finish(m.also.printing)] : undefined} />
      </div>
      {stats.map((s, k) => {
        const len = Math.max(1, (stats[k + 1]?.f ?? dur) - s.f);
        return (
          <Sequence key={k} from={s.f} durationInFrames={len} layout="none">
            <div style={{position: 'absolute', top: 1090, left: 70, width: SAFE.rail - 70, height: 370}}><Stat value={s.value} label={s.label} prefix={s.prefix} suffix={s.suffix} color={col} /></div>
          </Sequence>
        );
      })}
      {m.why ? (
        <div style={{position: 'absolute', top: 1375, left: 70, right: 1080 - SAFE.rail, fontSize: 36, fontWeight: 700, padding: '14px 22px', borderRadius: 20, background: C.panel, borderLeft: `8px solid ${col}`, opacity: whyIn * dim, transform: `translateY(${(1 - whyIn) * 30}px)`}}>{m.why}</div>
      ) : null}
    </Scene>
  );
};

const End: React.FC<{w: Week}> = ({w}) => {
  const icon = usePop(2, 9);
  const q = usePop(10);
  const url = usePop(26, 9);
  const cta = w.cta ?? {question: "What's your binder worth today?", url: 'fabtrades.net', foot: 'Free. Web, iPhone and Android.'};
  return (
    <Scene dur={100000} fadeOut={false}>
      <div style={{position: 'absolute', top: 330, left: 90, right: 90, textAlign: 'center'}}>
        <Img src={staticFile('icon.png')} style={{width: 230, height: 230, borderRadius: 50, transform: `scale(${icon})`, boxShadow: '0 30px 80px rgba(0,0,0,.6)'}} />
        <div style={{fontSize: 96, fontWeight: 800, lineHeight: 1.05, marginTop: 60, letterSpacing: -2, opacity: q, transform: `translateY(${(1 - q) * 50}px)`}}>{cta.question}</div>
        <div style={{fontSize: 84, fontWeight: 900, color: C.accent, marginTop: 50, transform: `scale(${interpolate(url, [0, 1], [0.6, 1])})`, opacity: Math.min(1, url * 2)}}>{cta.url}</div>
        <div style={{fontSize: 40, color: C.dim, marginTop: 24, opacity: url}}>{cta.foot}</div>
      </div>
    </Scene>
  );
};

/** A picture that pops up over the middle of the slide, holds, and slides away. */
const Shot: React.FC<{img: string; caption?: string; dur: number}> = ({img, caption, dur}) => {
  const frame = useCurrentFrame();
  const inn = usePop(0, 14);
  const out = interpolate(frame, [dur - 8, dur], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  // The picture fills the space it is given, whichever of width or height runs out first,
  // so a small screenshot is enlarged and a tall one stays inside the frame.
  const maxW = SAFE.rail - 70 - 12, maxH = caption ? 780 : 880;
  const [ratio, setRatio] = React.useState<number | null>(null);
  const [wait] = React.useState(() => delayRender('picture size'));
  const width = ratio ? Math.min(maxW, maxH * ratio) : maxW;
  return (
    <AbsoluteFill style={{fontFamily: FONT, color: C.text, opacity: Math.min(1, inn * 2) * out}}>
      <div style={{position: 'absolute', left: 70, right: 1080 - SAFE.rail, top: SAFE.top + 90, bottom: 1920 - SAFE.bottom, display: 'flex', flexDirection: 'column', justifyContent: 'center', transform: `translateY(${(1 - inn) * 160 + (1 - out) * 60}px) rotate(${(1 - inn) * 2 - 1}deg)`}}>
        <div style={{display: 'flex', justifyContent: 'center'}}>
          <div style={{borderRadius: 28, overflow: 'hidden', border: `6px solid ${C.text}`, boxShadow: '0 30px 90px rgba(0,0,0,.85)', background: C.panel}}>
            <Img src={staticFile(img)} onLoad={(e) => { setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight); continueRender(wait); }} onError={() => continueRender(wait)} style={{display: 'block', width, height: ratio ? width / ratio : 'auto'}} />
          </div>
        </div>
        {caption ? (
          <div style={{textAlign: 'center', marginTop: 22}}>
            <span style={{display: 'inline-block', padding: '14px 30px', borderRadius: 22, background: C.panel, border: `2px solid ${C.line}`, fontSize: 40, fontWeight: 700}}>{caption}</span>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/** Background glow, title bar, date and slide dots. These never fade between slides. */
const Chrome: React.FC<{w: Week}> = ({w}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const l = layout(w);
  const first = l.cards[0]?.from ?? l.end.from;
  // Background colour follows the slide (green for a riser, red for a faller) with a short blend.
  const stops: number[] = [0];
  const colors: string[] = [color(w.cards[w.thumbnail?.card ?? 0] ?? w.cards[0])];
  [...l.cards.map((c, i) => ({from: c.from, col: color(w.cards[i])})), {from: l.end.from, col: C.accent}].forEach(({from, col}) => {
    stops.push(Math.max(from - 4, stops[stops.length - 1] + 1));
    colors.push(colors[colors.length - 1]);
    stops.push(Math.max(from + 10, stops[stops.length - 1] + 1));
    colors.push(col);
  });
  const glow = interpolateColors(frame, stops, colors);
  // The marker glides to the next dot as each slide starts.
  const pos = l.cards.slice(1).reduce((sum, c) => sum + spring({frame: frame - c.from + 4, fps, config: {damping: 14, mass: 0.7}}), 0);
  const fade = (at: number, a: number, b: number) => interpolate(frame, [at - 2, at + 10], [a, b], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const titleIn = w.thumbnail ? fade(first, 0, 1) : 1;
  const out = fade(l.end.from, 1, 0);
  return (
    <>
      <Backdrop color={glow} />
      <div style={{opacity: Math.min(titleIn, out), transform: `translateY(${(1 - titleIn) * -30}px)`}}>
        <Header week={w.week} count={w.cards.length} pos={pos} dots={fade(first, 0, 1)} />
      </div>
    </>
  );
};

export const MarketMovers: React.FC<Week> = (w) => {
  const l = layout(w);
  // The optional intro screen takes over the end of the opening, if it fits inside it.
  const at = w.intro?.lines?.length ? Math.round(w.intro.at * FPS) : 0;
  const introAt = at > 15 && at < l.hook.dur - 15 ? at : null;
  const hookDur = introAt ?? l.hook.dur;
  return (
    <AbsoluteFill style={{background: C.bg}}>
      {w.audio ? <Audio src={staticFile(w.audio)} /> : null}
      <Chrome w={w} />
      <Sequence durationInFrames={hookDur}>
        {w.thumbnail?.lines?.length ? <Thumbnail w={w} dur={hookDur} /> : <Hook w={w} dur={hookDur} />}
      </Sequence>
      {introAt !== null ? (
        <Sequence from={introAt} durationInFrames={l.hook.dur - introAt}><Intro w={w} dur={l.hook.dur - introAt} /></Sequence>
      ) : null}
      {l.cards.map((c, i) => (
        <Sequence key={i} from={c.from} durationInFrames={c.dur}><CardScene w={w} i={i} dur={c.dur} from={c.from} /></Sequence>
      ))}
      <Sequence from={l.end.from} durationInFrames={l.end.dur}><End w={w} /></Sequence>
      {(w.shots ?? []).map((sh, i) => {
        const dur = Math.round((sh.dur ?? 4) * FPS);
        return <Sequence key={`shot${i}`} from={Math.round(sh.at * FPS)} durationInFrames={dur}><Shot img={sh.img} caption={sh.caption} dur={dur} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
