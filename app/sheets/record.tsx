'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, MapPin, Trash2 } from 'lucide-react';
import {
  type Campaign,
  type Entry,
  type Ledger,
  progress,
  range,
  today,
  tracksProgress,
} from '../../lib/ledger';
import { adviseCard, impact, purchaseGain, suggestCampaigns } from '../../lib/advise';
import { indexEntriesByCampaign } from '../../lib/entry-index';
import {
  isUnicard,
  matchUnicardMerchant,
  unicardActiveHundredCampaigns,
  unicardCapProgress,
} from '../../lib/unicard';
import { CardArt } from '../ui/card-art';
import { Meter } from '../ui/meter';
import { Sheet } from '../ui/sheet';
import { money, periodNames, whole } from '../format';

/** cardId is a choice and sticks; preferCardId (the card centred on 額度) yields to the merchant's best. */
export type Draft = {
  entry?: Entry;
  cardId?: string;
  preferCardId?: string;
  note?: string;
  amount?: number | null;
};

type Props = {
  data: Ledger;
  draft: Draft;
  notes: string[];
  busy: boolean;
  error: string;
  conflict: boolean;
  onSync: () => Promise<void>;
  onClose: () => void;
  onSave: (entry: Entry) => void;
  onDelete?: () => void;
};

/**
 * Amount, then where, then the card: by the time the card row is reached it is already ranked
 * for this purchase, and the campaigns it counts towards are picked from the merchant.
 */
export function RecordSheet({
  data,
  draft,
  notes,
  busy,
  error,
  conflict,
  onSync,
  onClose,
  onSave,
  onDelete,
}: Props) {
  const saved = draft.entry;
  const editing = !!saved?.id;
  const cards = useMemo(
    () => data.cards.filter(c => !c.lookupOnly || c.id === saved?.cardId),
    [data.cards, saved?.cardId],
  );
  const [amountText, setAmountText] = useState(
    saved?.amount ? String(saved.amount) : draft.amount ? String(draft.amount) : '',
  );
  const [note, setNote] = useState(saved?.note ?? draft.note ?? '');
  const [date, setDate] = useState(saved?.date || today());
  const [chosenCard, setChosenCard] = useState<string | null>(saved?.cardId || draft.cardId || null);
  // Null until the person picks by hand: from then on the merchant no longer overrides them.
  const [picked, setPicked] = useState<string[] | null>(editing ? saved!.campaignIds : null);
  const [advanced, setAdvanced] = useState(saved?.reward != null);
  const [rewardText, setRewardText] = useState(saved?.reward != null ? String(saved.reward) : '');
  const [showOff, setShowOff] = useState(false);

  const amount = Number(amountText) > 0 ? Number(amountText) : null;
  const index = useMemo(() => indexEntriesByCampaign(data.entries), [data.entries]);
  const ranked = useMemo(() => {
    const list = cards.map((card, order) => ({
      card,
      order,
      advice: adviseCard(card, data, note, amount, date || today(), index),
    }));
    if (!note.trim()) return list;
    return [...list].sort(
      (a, b) =>
        (b.advice?.gain ?? b.advice?.rate ?? 0) - (a.advice?.gain ?? a.advice?.rate ?? 0) ||
        a.order - b.order,
    );
  }, [cards, data, note, amount, date, index]);
  const best = note.trim() && ranked[0]?.advice?.specific ? ranked[0].card.id : null;
  // With nothing chosen and no merchant to rank by, start from the card in hand: the one centred on
  // 額度, else the one used last.
  const lastUsed = useMemo(() => {
    let pick: Entry | null = null;
    for (const e of data.entries) if (!pick || e.date >= pick.date) pick = e;
    return pick && cards.some(c => c.id === pick!.cardId) ? pick.cardId : null;
  }, [data.entries, cards]);
  const preferred = cards.some(c => c.id === draft.preferCardId) ? draft.preferCardId : null;
  const cardId = chosenCard || best || preferred || lastUsed || cards[0]?.id || '';
  const card = data.cards.find(c => c.id === cardId);
  const own = useMemo(
    () => data.campaigns.filter(c => c.cardId === cardId && tracksProgress(c)),
    [data.campaigns, cardId],
  );
  const activeOn = (c: Campaign) => !!card && !!date && range(c, card, date).active;
  const live = own.filter(activeOn);
  const off = own.filter(c => !activeOn(c));
  const suggestion = useMemo(() => suggestCampaigns(data, cardId, note, date), [data, cardId, note, date]);
  const chosen = picked ? picked.filter(id => own.some(c => c.id === id)) : suggestion.ids;
  const guessed = own.find(c => c.id === suggestion.guess);
  // Campaigns this form cannot show, such as query-only offers, stay attached when editing.
  const kept = editing
    ? saved!.campaignIds.filter(id =>
        data.campaigns.some(c => c.id === id && c.cardId === cardId && !tracksProgress(c)),
      )
    : [];
  const effects = useMemo(
    () => (card && amount ? impact(data, card, chosen, amount, date, index, saved?.id || undefined) : []),
    [card, data, chosen, amount, date, index, saved?.id],
  );
  const effectOf = (id: string) => effects.find(e => e.c.id === id);
  // What each offer has already given this period, before this purchase.
  const sofar = (c: Campaign) =>
    card
      ? progress(
          c,
          card,
          (index.get(c.id) || []).filter(e => e.id !== saved?.id),
          date || today(),
        )
      : null;
  const lost = Math.max(0, ...effects.map(e => e.lost));
  const uniCap = useMemo(
    () => (card && isUnicard(card) ? unicardCapProgress(data, card, date || today(), saved?.id) : null),
    [card, data, date, saved?.id],
  );
  const uniMatch = useMemo(
    () =>
      card && isUnicard(card) && note.trim()
        ? matchUnicardMerchant(note, unicardActiveHundredCampaigns(data, card, date || today()))
        : null,
    [card, data, note, date],
  );
  const uniOver = uniCap && uniMatch && amount ? Math.max(0, amount - uniCap.spendRemaining) : 0;
  const uniBonusAdd =
    uniCap && uniMatch && amount
      ? Math.round(Math.min((amount * uniCap.bonusRate) / 100, uniCap.remaining) * 100) / 100
      : 0;
  const uniAfterPercent =
    uniCap && uniMatch && amount && uniCap.cap > 0
      ? Math.min(100, ((uniCap.value + (amount * uniCap.bonusRate) / 100) / uniCap.cap) * 100)
      : undefined;
  const totalLost = Math.max(lost, uniOver);
  // Same total the card row shows: the everyday rate plus each capped offer this purchase counts towards.
  const gain = amount
    ? purchaseGain(ranked.find(item => item.card.id === cardId)?.advice ?? null, effects, amount)
    : 0;
  const valid = !!amount && !!card && !!date;
  // Ranking can reorder the row under the chosen card; keep that card in view.
  const picker = useRef<HTMLDivElement>(null);
  const order = ranked.map(item => item.card.id).join();
  useEffect(() => {
    const el = picker.current;
    const target = el?.querySelector<HTMLElement>('[aria-checked=true]');
    if (el && target)
      el.scrollTo({
        left: target.offsetLeft - (el.clientWidth - target.offsetWidth) / 2,
        behavior: 'smooth',
      });
  }, [cardId, order]);

  function toggle(id: string, on: boolean) {
    setPicked(on ? [...chosen, id] : chosen.filter(x => x !== id));
  }
  function pickCard(id: string) {
    setChosenCard(id);
    setPicked(null);
  }
  function save() {
    if (!valid || busy) return;
    onSave({
      id: saved?.id || '',
      cardId,
      date,
      amount: amount!,
      note: note.trim(),
      campaignIds: [...new Set([...chosen, ...kept])],
      reward: rewardText === '' ? null : Number(rewardText),
    });
  }

  return (
    <Sheet
      title={editing ? '編輯消費' : '記一筆'}
      full
      locked={busy}
      onClose={onClose}
      left={
        <button type="button" className="text" disabled={busy} onClick={onClose}>
          取消
        </button>
      }
      right={
        <button type="button" className="text strong" disabled={busy || !valid} onClick={save}>
          {busy ? '儲存中' : '儲存'}
        </button>
      }
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          save();
        }}
      >
        <div className="amount-pad">
          <div className="amount-input">
            <span>NT$</span>
            <div
              className="amount-field"
              style={
                {
                  '--amount': `${amountText.length > 9 ? 32 : amountText.length > 6 ? 42 : 52}px`,
                } as React.CSSProperties
              }
            >
              <input
                aria-label="消費金額"
                className="num"
                type="number"
                inputMode="decimal"
                min="0.01"
                max="10000000000"
                step="0.01"
                data-autofocus={!editing || undefined}
                placeholder="0"
                value={amountText}
                onChange={e => setAmountText(e.target.value)}
              />
            </div>
          </div>
        </div>
        <label className="where">
          <MapPin size={17} />
          <input
            aria-label="在哪裡刷"
            maxLength={500}
            enterKeyHint="done"
            value={note}
            onChange={e => {
              setNote(e.target.value);
              if (!editing) setPicked(null);
            }}
            placeholder="在哪裡刷？蝦皮、全聯…"
          />
        </label>
        {notes.length > 0 && (
          <div className="chips" role="group" aria-label="常用通路">
            {notes.map(n => (
              <button
                type="button"
                key={n}
                className="chip"
                aria-pressed={note === n}
                onClick={() => {
                  setNote(note === n ? '' : n);
                  if (!editing) setPicked(null);
                }}
              >
                {n}
              </button>
            ))}
          </div>
        )}

        <div className="form-label">
          <span>{best ? '依這筆排序' : '刷哪張'}</span>
        </div>
        <div className="picker" ref={picker} role="radiogroup" aria-label="信用卡">
          {ranked.map(({ card: c, advice }) => {
            // The rate always; with an amount, what this purchase would earn beside it.
            const est = (
              <>
                {advice && advice.rate > 0 ? `${advice.rate}%` : '—'}
                {amount && advice?.gain != null && <small>+{money(advice.gain)}</small>}
              </>
            );
            return (
              <button
                type="button"
                role="radio"
                key={c.id}
                className="pick"
                aria-checked={cardId === c.id}
                onClick={() => pickCard(c.id)}
              >
                <CardArt card={c} />
                <b className="name">{c.name}</b>
                <span className={`est${advice?.specific ? ' good' : ''}`}>
                  {est}
                  {best === c.id && <i className="best-tag">最佳</i>}
                </span>
              </button>
            );
          })}
        </div>
        {!data.cards.some(c => c.id === cardId) && <p className="inline-error">原卡片已刪除，請重新選擇。</p>}

        {amount && card && (
          <div
            className={`hint${totalLost > 0 ? ' warn' : gain > 0 ? ' good' : ''}`}
            style={{ marginTop: 10 }}
          >
            <span className="num">
              {lost > 0
                ? `這筆有 NT$ ${whole(lost)} 超過上限，拿不到回饋`
                : uniOver > 0
                  ? `這筆有 NT$ ${whole(uniOver)} 超過百大加碼上限（僅享基本 1%），預估回饋 NT$ ${money(gain)}`
                  : gain > 0
                    ? `預估回饋 NT$ ${money(gain)}`
                    : '這筆沒有計入回饋活動'}
            </span>
          </div>
        )}

        {uniCap && (
          <div className="uni-record-cap" aria-label="Unicard 百大月加碼額度預覽">
            <div className="uni-record-top">
              <div className="cell-main">
                <span className="cell-title">
                  百大特店加碼（{uniCap.label}）
                  {uniMatch && <em className="uni-record-tag">{uniMatch.merchant}</em>}
                </span>
                <span className="cell-sub num">
                  加碼 {uniCap.bonusRate}% · 本月已領 {money(uniCap.earned)} / {money(uniCap.cap)} 點
                </span>
                <span className="cell-sub num">
                  {uniMatch && amount
                    ? uniCap.spendRemaining - amount <= 0
                      ? '這筆後百大加碼已滿'
                      : `這筆後還能刷 ${whole(uniCap.spendRemaining - amount)}`
                    : uniCap.status === 'full'
                      ? '本月百大加碼已領滿'
                      : `本月還能刷 ${whole(uniCap.spendRemaining)}`}
                </span>
              </div>
              {uniBonusAdd > 0 && <span className="check-gain num">+{money(uniBonusAdd)}</span>}
            </div>
            <div className="preview">
              <Meter value={uniCap.percent} after={uniAfterPercent} done={uniCap.status === 'full'} />
            </div>
          </div>
        )}

        <div className="form-label">
          <span>
            計入活動 · {chosen.length}
            {suggestion.matched && !picked ? ' · 依通路自動選' : ''}
          </span>
          {own.length > 0 && (
            <button
              type="button"
              className="link"
              style={{ fontSize: 13 }}
              onClick={() => setPicked(chosen.length ? [] : live.map(c => c.id))}
            >
              {chosen.length ? '全部取消' : '選當期'}
            </button>
          )}
        </div>
        {own.length ? (
          <div className="form-group">
            {live.map(c => (
              <Activity
                key={c.id}
                c={c}
                checked={chosen.includes(c.id)}
                effect={effectOf(c.id)}
                sofar={sofar(c)}
                onChange={v => toggle(c.id, v)}
              />
            ))}
            {off.length > 0 && (
              <button
                type="button"
                className="disclosure"
                aria-expanded={showOff}
                onClick={() => setShowOff(v => !v)}
              >
                {showOff ? '收起' : '顯示'}不在此日期的活動 {off.length}
                <ChevronDown size={14} />
              </button>
            )}
            {showOff &&
              off.map(c => (
                <Activity
                  key={c.id}
                  c={c}
                  warn
                  checked={chosen.includes(c.id)}
                  effect={effectOf(c.id)}
                  onChange={v => toggle(c.id, v)}
                />
              ))}
          </div>
        ) : (
          <p className="form-foot">這張卡沒有追蹤中的活動，仍可先儲存消費。</p>
        )}
        {!!note.trim() && !suggestion.matched && own.length > 0 && !picked && (
          <p className="form-foot">
            沒有辨識出這個通路，
            {guessed
              ? `先只算進「${guessed.name}」`
              : chosen.length
                ? '先只算一般消費都有的活動'
                : '先不算進活動'}
            ，不對可自行調整。
          </p>
        )}

        <div className="form-group" style={{ marginTop: 14 }}>
          <label className="field">
            <span>日期</span>
            <input type="date" required value={date} onChange={e => setDate(e.target.value)} />
          </label>
        </div>
        <button
          type="button"
          className="disclosure"
          aria-expanded={advanced}
          style={{ marginTop: 6 }}
          onClick={() => setAdvanced(v => !v)}
        >
          實際回饋（選填）
          <ChevronDown size={14} />
        </button>
        {advanced && (
          <>
            <div className="form-group">
              <label className="field">
                <span>實際回饋</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="10000000000"
                  step="0.01"
                  value={rewardText}
                  onChange={e => setRewardText(e.target.value)}
                  placeholder="依回饋率估算"
                />
                <span className="unit">NT$</span>
              </label>
            </div>
            <p className="form-foot">
              {effects.filter(e => e.c.kind === 'reward').length > 1
                ? `同一金額會分別計入已勾選的 ${effects.filter(e => e.c.kind === 'reward').length} 個回饋活動；各活動回饋不同時請留空。`
                : '留空則依活動回饋率估算；滿額活動不使用此欄位。'}
            </p>
          </>
        )}

        {error && (
          <div role="alert" className="inline-error">
            {error}
            {conflict && (
              <button type="button" disabled={busy} onClick={() => void onSync()}>
                同步最新帳簿（表單會保留）
              </button>
            )}
          </div>
        )}
        {editing && onDelete && (
          <button
            type="button"
            className="btn btn-danger btn-block"
            style={{ marginTop: 22 }}
            disabled={busy}
            onClick={onDelete}
          >
            <Trash2 size={17} />
            刪除消費
          </button>
        )}
      </form>
    </Sheet>
  );
}

const periodWord: Record<Campaign['period'], string> = {
  month: '本月',
  bill: '本期',
  quarter: '本季',
  custom: '活動',
};

function Activity({
  c,
  checked,
  onChange,
  warn,
  effect,
  sofar,
}: {
  c: Campaign;
  checked: boolean;
  onChange: (v: boolean) => void;
  warn?: boolean;
  effect?: ReturnType<typeof impact>[number];
  sofar?: ReturnType<typeof progress> | null;
}) {
  // Room is the decision, so it shows before any amount is typed.
  const used = sofar?.active
    ? c.kind === 'reward'
      ? `${periodWord[c.period]}已領 ${money(sofar.earned)} / ${money(c.target)} 元`
      : `${periodWord[c.period]}已刷 ${money(sofar.spend)} / 滿 ${money(c.target)}`
    : '';
  const line =
    c.kind === 'reward'
      ? `${c.rate}% · ${used || `上限 ${money(c.target)} · ${periodNames[c.period]}`}`
      : used || `滿 ${money(c.target)} · ${periodNames[c.period]}`;
  const add =
    effect && checked && c.kind === 'reward' ? ((effect.after - effect.before) / 100) * c.target : 0;
  const left =
    effect && effect.spendLeft !== null
      ? effect.spendLeft <= 0
        ? c.kind === 'reward'
          ? '這筆後已滿'
          : '這筆後達標'
        : `這筆後${c.kind === 'reward' ? '還能刷' : '還差'} ${whole(effect.spendLeft)}`
      : '';
  return (
    <label className="check-cell">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="box">
        <Check size={14} strokeWidth={3} />
      </span>
      <span className="cell-main">
        <span className="cell-title">{c.name}</span>
        <span className="cell-sub">
          {line}
          {warn && <span style={{ color: 'var(--near)' }}> · 不在活動期間</span>}
        </span>
        {left && <span className="cell-sub">{left}</span>}
        {effect && (
          <div className="preview">
            <Meter value={effect.before} after={effect.after} goal={c.kind === 'spend'} />
          </div>
        )}
      </span>
      {add > 0 && <span className="check-gain num">+{money(add)}</span>}
    </label>
  );
}

/** Most recent distinct notes power the one-tap shortcuts. */
export function recentNotes(entries: Entry[]) {
  return [
    ...new Set(
      entries
        .map((e, i) => ({ e, i }))
        .sort((a, b) => b.e.date.localeCompare(a.e.date) || b.i - a.i)
        .map(x => x.e.note.trim())
        .filter(Boolean),
    ),
  ].slice(0, 8);
}
