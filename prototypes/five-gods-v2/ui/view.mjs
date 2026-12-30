// PROTOTYPE - NOT FOR PRODUCTION
import {shopMarkup,shopKey} from './shop-view.mjs';
import {DailyHud} from './daily-hud.mjs';
import {t, GODS, godName, cardText, numberText, timeText} from './strings.mjs';
import {icon, godPortrait, statueArtwork} from './icons.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const text = (node, value) => { if (node.textContent !== String(value)) node.textContent = String(value); };
const button = (action, label, cls = '', attrs = '') => `<button type="button" class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const slotUnit = (frame, slot) => (frame?.roster?.units ?? frame?.units ?? []).find(unit => unit.slot === slot);
const amount = (frame, key) => frame?.[key] ?? frame?.totals?.[key];
const trainingPreviews = state => state.settingsBack==='lobby'&&['lobby','result'].includes(state.frame?.phase)
  ? state.frame.trainingPreviews : null;

function criticalStats(frame) {
  const profiles=frame?.criticalProfiles;
  if(!profiles)return `<div class="pause-emblem">${icon('pause')}</div>`;
  const multiplier=numberText(profiles[GODS[0]].criticalMultiplier,2);
  const active=frame.progression?.normal?.team_critical;
  return `<section class="critical-stats">
    <header><h2>${esc(t('criticalTitle'))}</h2><span>${esc(t('criticalMultiplier',{multiplier}))}</span></header>
    <dl>${GODS.map(god=>`<div data-god="${god}"><dt>${icon(god)}${esc(godName(god))}</dt><dd>${esc(t('criticalRate',{rate:numberText(profiles[god].criticalBp/100,2)}))}</dd></div>`).join('')}</dl>
    ${active?`<p>${icon('team')}${esc(t('criticalActive'))}</p>`:''}
  </section>`;
}

function trainingOptions(counts) {
  return `<div class="setting-group training-preview"><h2 id="training-label">${esc(t('trainingLabel'))}</h2>
    <p id="training-note">${esc(t('trainingNote'))}</p>
    <div class="segmented" role="group" aria-labelledby="training-label" aria-describedby="training-note">
      ${counts.map(count=>button('training-preview',esc(count?t('trainingEach',{count}):t('trainingNone')),'setting-segment',`data-count="${count}" data-key="training-${count}"`)).join('')}
    </div></div>`;
}

function cardCategory(card) {
  if(card.unit_type==='team')return t('teamUpgrade');
  if(card.kind==='core')return t(card.level===1?'coreLearn':'coreUpgrade');
  return t('normalUpgrade');
}

export class BattleView {
  constructor(root) {
    this.root = root;
    this.dialogType = null;
    this.dialogKey = null;
    this.returnFocus = null;
    this.unitSignatures = new Map();
    root.innerHTML = `<main class="game" aria-label="${esc(t('screenLabel'))}">
      <section class="battle-shell" aria-label="${esc(t('screenLabel'))}">
        <div class="world" id="world">
          <canvas id="battle-canvas" role="img" aria-label="${esc(t('canvasLabel'))}"></canvas>
          <div class="world-vignette" aria-hidden="true"></div>
          <button type="button" data-action="daily-cast" class="daily-drop" hidden></button>
          <header class="topbar">
            <div class="wave-readout" id="wave-readout">${esc(t('unknown'))}</div>
            <time class="time-readout" id="time-readout">${esc(t('unknown'))}</time>
            ${button('pause', icon('pause'), 'pause-button icon-button', `aria-label="${esc(t('pauseAria'))}"`)}
          </header>
          <div class="portrait-hint">${esc(t('portraitHint'))}</div>
          <div class="coin-readout" id="coin-readout">${icon('coin')}<span>${esc(t('unknown'))}</span></div>
          <div class="world-status" id="world-status" aria-hidden="true"></div>
        </div>
        <section class="wall-row" aria-label="${esc(t('wall'))}">
          <div class="wall-health"><div class="wall-caption"><span>${esc(t('wall'))}</span><span id="wall-numbers">${esc(t('unknown'))}</span></div><div class="wall-track" id="wall-track" role="progressbar" aria-label="${esc(t('wall'))}"><div id="wall-fill"></div></div></div>
          ${button('summon', `${icon('summon')}<span id="summon-cost">${esc(t('unknown'))}</span>`, 'summon-button', 'aria-describedby="action-hint"')}
        </section>
        <p class="action-hint sr-only" id="action-hint"></p>
        <div class="formation" role="group" aria-label="${esc(t('formationAria'))}">${Array.from({length:14}, (_, slot) => button('slot', '', 'slot', `data-slot="${slot}" data-key="slot-${slot}"`)).join('')}</div>
        <footer class="statue-area"><div class="daily-tray" hidden></div>${button('statue', `<span class="statue-halo" aria-hidden="true"></span>${statueArtwork()}<span class="statue-badge" id="statue-badge" hidden></span>`, 'statue-button', 'data-key="statue"')}${button('expansion', '<span class="expansion-entry-label"></span><span class="expansion-local-label"></span>', 'expansion-button', 'hidden data-key="expansion"')}</footer>
      </section>
      <div class="dialog-backdrop" id="dialog-backdrop" hidden><section class="dialog" id="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1"></section></div>
      <div class="toast" id="toast" hidden></div>
      <div class="processing" id="processing" hidden aria-hidden="true"><span></span>${esc(t('processing'))}</div>
      <div class="sr-only" id="announcer" role="status" aria-live="polite" aria-atomic="true"></div>
      <div class="drag-ghost" id="drag-ghost" hidden aria-hidden="true"></div>
    </main>`;
    this.game = root.querySelector('.game');
    this.stage = root.querySelector('.battle-shell');
    this.canvas = root.querySelector('canvas');
    this.dialog = root.querySelector('#dialog');
    this.backdrop = root.querySelector('#dialog-backdrop');
    this.slots = [...root.querySelectorAll('.slot')];
    this.summon = root.querySelector('[data-action="summon"]');
    this.statue = root.querySelector('[data-action="statue"]');
    this.expandButton = root.querySelector('[data-action="expansion"]');
  }

  update(state) {
    this.state = state;
    this.dailyHud??=new DailyHud(this);
    this.dailyHud.update(state);
    const f = state.frame;
    const live = f?.phase === 'battle';
    const units = f?.roster?.units ?? f?.units ?? [];
    const max = f?.wall?.maxHp;
    const hp = f?.wall?.hp ?? amount(f, 'wallHp');
    const coins = amount(f, 'coins');
    const cost = f?.roster?.nextCost ?? f?.nextCost;
    const capacity = f?.roster?.capacity ?? f?.capacity;
    const full = Number.isFinite(capacity) && units.length >= capacity;
    const expandable = live && full && capacity < 14 && !f?.roster?.expansionUsed;
    const poor = Number.isFinite(coins) && Number.isFinite(cost) && coins < cost;
    const pending = f?.pendingChoices ?? 0;
    const hasBattle = f && !['lobby','error'].includes(f.phase);
    const wave = f?.wave?.index ?? f?.waveIndex;
    text(this.root.querySelector('#wave-readout'), Number.isFinite(wave) ? t('wave',{wave,total:f.wave?.total ?? 5}) : t('unknown'));
    text(this.root.querySelector('#time-readout'), hasBattle ? timeText(f.now) : t('unknown'));
    this.root.querySelector('#time-readout').setAttribute('aria-label', t('battleTime',{time:timeText(f?.now)}));
    text(this.root.querySelector('#coin-readout span'), numberText(coins));
    this.root.querySelector('#coin-readout').setAttribute('aria-label', t('coinsAria',{coins:numberText(coins)}));
    text(this.root.querySelector('#wall-numbers'), `${numberText(hp)} / ${numberText(max)}`);
    const track = this.root.querySelector('#wall-track');
    track.setAttribute('aria-valuemin','0'); track.setAttribute('aria-valuemax', String(max ?? 0)); track.setAttribute('aria-valuenow', String(hp ?? 0));
    this.root.querySelector('#wall-fill').style.width = `${max > 0 ? Math.max(0,Math.min(100,hp/max*100)) : 0}%`;
    track.classList.toggle('is-low', max > 0 && hp/max < .3);
    text(this.root.querySelector('#summon-cost'), numberText(cost));
    this.summon.setAttribute('aria-label', t('summonAria',{cost:numberText(cost)}));
    this.summon.disabled = !live || state.busy || full || poor || !Number.isFinite(cost);
    this.root.querySelector('[data-action="pause"]').disabled = !live || state.busy;
    let hint = t('summonReady');
    if (state.selectedSource != null) hint = t('selectSource');
    else if (full) hint = t(expandable?'summonFullExpandable':'summonFull');
    else if (poor) hint = t('summonPoor',{amount:numberText(cost-coins)});
    else if (!hasBattle) hint = '';
    text(this.root.querySelector('#action-hint'),hint);
    for (let slot=0;slot<14;slot++) {
      const node = this.slots[slot], unit = slotUnit(f,slot);
      const locked = !Number.isFinite(capacity) || slot >= capacity;
      const source = state.selectedSource != null ? slotUnit(f,state.selectedSource) : null;
      const target = source && unit && source.id !== unit.id && source.god === unit.god && source.tier === unit.tier && unit.tier < 5;
      const pair = unit && unit.tier < 5 && units.some(other => other.id !== unit.id && other.god === unit.god && other.tier === unit.tier);
      const signature = unit ? `${unit.id}:${unit.god}:${unit.tier}` : locked ? 'locked' : 'empty';
      if(this.unitSignatures.get(slot) !== signature) {
        node.innerHTML = unit ? `${godPortrait(unit.god)}<span class="slot-god">${esc(godName(unit.god))}</span><span class="slot-tier">${esc(t('tier',{tier:unit.tier}))}</span><span class="pair-mark" aria-hidden="true"></span>` : locked ? icon('lock','slot-lock') : '<span class="empty-mark" aria-hidden="true"></span>';
        this.unitSignatures.set(slot,signature);
      }
      node.dataset.god = unit?.god ?? '';
      node.dataset.unitId = unit?.id ?? '';
      node.className = `slot ${locked?'is-locked':unit?'is-occupied':'is-empty'}${state.selectedSource===slot?' is-source':''}${target?' is-target':''}${pair?' is-paired':''}`;
      node.setAttribute('aria-label',unit ? `${t('slotAria',{slot:slot+1,god:godName(unit.god),tier:unit.tier})}${state.selectedSource===slot?'，'+t('sourceAria'):target?'，'+t('targetAria'):''}` : locked ? t('lockedAria',{slot:slot+1}) : t('emptyAria',{slot:slot+1}));
      node.setAttribute('aria-pressed',state.selectedSource===slot?'true':'false');
      node.setAttribute('aria-disabled',String(!live || state.busy || !unit));
    }
    this.statue.classList.toggle('has-pending',pending>0);
    this.statue.disabled = !live || state.busy || pending===0;
    this.statue.setAttribute('aria-label',pending>0?t('statueAria',{count:pending}):t('statueEmptyAria'));
    const badge=this.root.querySelector('#statue-badge'); badge.hidden=pending===0; text(badge,t('pendingBadge',{count:pending}));
    this.expandButton.hidden = !expandable;
    this.expandButton.disabled = !expandable || state.busy;
    text(this.expandButton.querySelector('.expansion-entry-label'),t('expansionEntry',{gain:Math.min(2,14-(capacity??14))}));
    text(this.expandButton.querySelector('.expansion-local-label'),t('expansionLocal'));
    this.expandButton.setAttribute('aria-label',t('expansionAria',{gain:Math.min(2,14-(capacity??14))}));
    this.game.classList.toggle('can-expand',expandable);
    this.root.querySelector('#processing').hidden=!state.busy;
    this.game.setAttribute('aria-busy',String(state.busy));
    this.game.dataset.phase=f?.phase ?? 'loading';
    this.game.classList.toggle('has-source',state.selectedSource!=null);
    this.game.classList.toggle('is-summon-blocked',Boolean(live && (full||poor)));
    this.game.dataset.text=state.settings.largeText?'large':'normal';
    this.game.classList.toggle('reduce-motion',state.settings.reduceMotion);
    this.game.classList.toggle('alternate-palette',state.settings.alternatePalette);
    return this.updateDialog(state);
  }

  updateDialog(state) {
    const f = state.frame;
    let type = state.screen;
    if (!type) type = f?.phase==='choices'?'choices':f?.phase==='expansion'?'expansion':f?.phase==='paused'?'paused':f?.phase==='result'?'result':f?.phase==='error'?'error':!f || f.phase==='lobby'?'lobby':null;
    const choice = f?.choice;
    const attempt=choice?.attempt??f?.shop?.offer?.attempt;
    if(attempt?.status==='pending')type='ad';
    const key=JSON.stringify([type,
      type==='choices'?[choice?.id,choice?.candidates?.map(c=>c.id),choice?.doubleEntitled,attempt?.status]:
      type==='result'?[f.runId,shopKey(state)]:
      type==='ad'?attempt.id:type==='expansion'?f?.expansion?.id:
      type==='lobby'?[f?.shop?.day,f?.shop?.inventory,f?.shop?.pending,f?.marketWarning]:
      type==='settings'?trainingPreviews(state):null]);
    const changed = key!==this.dialogKey;
    if(changed) {
      const oldKey = document.activeElement?.dataset?.key ?? document.activeElement?.dataset?.action;
      if(!this.dialogType && type) {
        const active=document.activeElement;
        // A pending command may disable its trigger and move focus to body.
        this.returnFocus=this.stage.contains(active)&&active.matches('button,[href],input,[tabindex="0"]')?active:this.root.querySelector(`[data-action="${type==='choices'?'statue':type==='expansion'?'expansion':'pause'}"]`);
      }
      this.dialogType=type; this.dialogKey=key;
      if(type)this.toast('');
      this.backdrop.hidden=!type;
      this.stage.inert=Boolean(type);
      if(type) {
        this.dialog.className=`dialog dialog-${type}`;
        this.dialog.innerHTML=this.dialogMarkup(type,state);
        this.dialog.scrollTop=0;
        const feedback=document.createElement('p');feedback.className='dialog-feedback';feedback.hidden=true;feedback.setAttribute('role','status');
        this.dialog.append(feedback);
        requestAnimationFrame(()=>{
          if(this.dialogKey!==key)return;
          const same=oldKey && [...this.dialog.querySelectorAll('button')].find(b=>(b.dataset.key??b.dataset.action)===oldKey && !b.disabled);
          (same ?? this.dialog.querySelector('[data-initial-focus]') ?? this.dialog).focus({preventScroll:true});
        });
      } else {
        const previous=this.returnFocus;
        this.returnFocus=null;
        requestAnimationFrame(()=>{ if(!this.dialogType)(previous?.isConnected&&!previous.disabled&&!previous.closest('[hidden]')&&previous.getClientRects().length?previous:this.root.querySelector('[data-action="pause"]')).focus({preventScroll:true}); });
      }
    }
    if(!type)return changed;
    if(type==='lobby') {
      for(const node of this.dialog.querySelectorAll('[data-action="preference"]')) {
        const selected=node.dataset.god===state.preference;
        node.classList.toggle('is-chosen',selected); node.setAttribute('aria-pressed',String(selected));
      }
      const start=this.dialog.querySelector('[data-action="start"]');
      start.disabled=state.busy || !state.ready || !state.preference;
      text(start.querySelector('span'),state.busy?t('startBusy'):t('start'));
      const hint=state.trainingPreview?t('trainingHint',{count:state.trainingPreview}):t('preferenceHint');
      text(this.dialog.querySelector('.lobby-start-hint'),!state.ready?t('loading'):state.preference?hint:
        state.trainingPreview?`${t('startHint')} · ${hint}`:t('startHint'));
    } else if(type==='choices') this.updateChoices(state);
    else if(type==='settings') this.updateSettings(state);
    if(!['lobby','choices'].includes(type)) for(const node of this.dialog.querySelectorAll('button[data-command]')) node.disabled=state.busy;
    const err=this.dialog.querySelector('#error-details');if(err)text(err,state.error ?? f?.error ?? t('connectionLost'));
    return changed;
  }

  dialogMarkup(type,state) {
    const f=state.frame;
    const heading=(eyebrow,title,body='')=>`<div class="dialog-heading">${eyebrow?`<p class="eyebrow">${esc(eyebrow)}</p>`:''}<h1 id="dialog-title" tabindex="-1" data-initial-focus>${esc(title)}</h1>${body?`<p class="dialog-intro">${esc(body)}</p>`:''}</div>`;
    if(type==='ad')return `${heading(t('demoAd'),t('demoHint'),t(f.choice?'adCard':'adShop'))}
      <div class="demo-ad-choices">${['adDone','adDelay','adFail','adCancel'].map((key,i)=>button(['ad-success','ad-unknown','ad-failed','ad-cancel'][i],esc(t(key)),i===0?'primary-button':'secondary-button','data-command')).join('')}</div>`;
    if(type==='single')return `${heading(t('choicesEyebrow'),t('oneOnly'))}<div class="demo-ad-choices">${button('single-confirm',esc(t('oneConfirm')),'primary-button','data-command')}${button('single-back',esc(t('changeMind')),'secondary-button','data-command')}</div>`;
    if(type==='leave')return `${heading('',t('leaveCheck'),t('leaveHint'))}<div class="demo-ad-choices">${button('leave-back',esc(t('stay')),'primary-button','data-command')}${button('leave-confirm',esc(t('leaveRun')),'secondary-button','data-command')}</div>`;
    if(type==='lobby')return `<div class="lobby-art">${statueArtwork()}<span class="lobby-orbit" aria-hidden="true"></span></div>${heading(t('lobbyEyebrow'),t('title'),t('lobbyBody'))}<div class="preference-legend">${esc(t('preferenceLegend'))}</div><div class="preferences" role="group" aria-label="${esc(t('preferenceLegend'))}">${GODS.map(god=>button('preference',`${icon(god)}<span>${esc(godName(god))}</span><span class="preference-check" aria-hidden="true">${icon('check')}</span>`,'preference-button',`data-god="${god}" data-key="pref-${god}" aria-pressed="false" aria-label="${esc(t('god_'+god+'Flavor'))}"`)).join('')}</div><div class="lobby-tips">${[1,2,3].map(n=>`<p><span class="tip-index" aria-hidden="true">${String(n).padStart(2,'0')}</span>${esc(t('lobbyTip'+n))}</p>`).join('')}</div>${loadout(f?.shop,state)}${f?.shop?.pending?button('continue-shop',esc(t('continueShop'))+' · '+f.shop.pending,'secondary-button shop-resume','data-key="continue-shop"'):''}${button('start',`<span>${esc(t('start'))}</span>${icon('arrow')}`,'primary-button start-button','data-command data-key="start"')}<p class="lobby-start-hint"></p>${button('settings',icon('settings')+esc(t('lobbySettings')),'text-button lobby-settings')}`;
    if(type==='choices')return `${button('defer','×','defer-x',`data-key="close-choice" aria-label="${esc(t('dismiss'))}"`)}${heading(t('choicesEyebrow'),t('choicesTitle'))}<p class="choice-instruction" id="choice-instruction"></p><div class="choice-list">${(f?.choice?.candidates??[]).map(card=>{const c=cardText(card);return `<article class="choice-card" data-card-id="${esc(card.id)}" data-god="${esc(card.unit_type)}">${button('card',`<span class="card-god-mark" aria-hidden="true">${icon(card.unit_type)}</span><span class="card-type">${esc(cardCategory(card))}</span><span class="card-name">${esc(c.name)}</span><span class="card-description">${esc(c.description)}</span><span class="card-selection" aria-hidden="true">${icon('check')}</span>`,'card-main',`data-card-id="${esc(card.id)}" data-key="card-${esc(card.id)}" data-command aria-pressed="false" aria-label="${esc(t('candidateAria',c))}"`)}${button('lock',icon('lock'), 'card-lock',`data-card-id="${esc(card.id)}" data-key="lock-${esc(card.id)}" data-command aria-pressed="false"`)}</article>`;}).join('') || `<div class="empty-choice">${icon('star')}<h2>${esc(t('choiceEmpty'))}</h2><p>${esc(t('choiceEmptyBody'))}</p></div>`}</div><p class="short-pool" id="short-pool" hidden>${esc(t('choiceShort'))}</p><div class="local-benefits"><div class="benefit-buttons">${button('choice-upgrade',`${icon('refresh')}<span id="refresh-label"></span>`,'secondary-button','data-command data-key="refresh"')}</div><p class="refresh-hint" role="status"></p></div><div class="dialog-actions">${button('defer',esc(t('defer')),'secondary-button','data-command data-key="defer"')}${button('confirm',esc(t('confirm')),'primary-button','data-command data-key="confirm"')}</div>`;
    if(type==='paused')return `${heading(t('pauseEyebrow'),t(f?.pauseReason==='background'?'backgroundTitle':'pauseTitle'),t(f?.pauseReason==='background'?'backgroundBody':'pauseBody'))}${criticalStats(f)}${battleLoadout(f?.daily)}${button('resume',icon('arrow')+esc(t('resume')),'primary-button','data-command data-key="resume"')}<div class="pause-tools">${button('settings',icon('settings')+esc(t('settings')),'secondary-button')}${button('help',icon('star')+esc(t('help')),'secondary-button')}</div>${button('leave',esc(t('leaveRun')),'text-button leave-run','data-key="leave"')}<p class="pause-clock">${esc(timeText(f?.now))}</p>`;
    if(type==='expansion')return `${heading(t('expansionEyebrow'),t('expansionTitle'),t('expansionBody',{capacity:f?.expansion?.capacity,total:(f?.expansion?.capacity??0)+(f?.expansion?.gain??0)}))}<p class="expansion-disclosure">${esc(t('expansionDisclosure'))}</p><div class="expansion-options">${button('expansion-ad',icon('arrow')+esc(t('expansionAd')),'primary-button','data-command data-key="expansion-ad"')}${button('expansion-failed',esc(t('expansionFailed')),'secondary-button','data-command data-key="expansion-failed"')}${button('expansion-cancel',icon('back')+esc(t('expansionCancel')),'text-button','data-command data-key="expansion-cancel"')}</div><p class="expansion-note">${esc(t('expansionNote'))}</p>`;
    if(type==='settings'){
      const previews=trainingPreviews(state);
      return `${heading('',t(previews?'lobbySettings':'settingsTitle'),t(previews?'lobbySettingsBody':'settingsBody'))}${previews?trainingOptions(previews):''}<div class="setting-group"><h2>${esc(t('textSize'))}</h2><div class="segmented">${button('text-normal',esc(t('textNormal')),'setting-segment','data-key="text-normal"')}${button('text-large',esc(t('textLarge')),'setting-segment','data-key="text-large"')}</div></div><div class="setting-group toggle-group"><span>${esc(t('reducedMotion'))}</span>${button('motion-toggle','', 'toggle-button','role="switch" data-key="motion"')}</div><div class="setting-group toggle-group"><span>${esc(t('alternatePalette'))}</span>${button('palette-toggle','', 'toggle-button','role="switch" data-key="palette"')}</div>${button('settings-back',icon('back')+esc(t('back')),'primary-button','data-key="settings-back"')}`;
    }
    if(type==='help')return `${heading('',t('controlsTitle'))}<div class="help-copy">${['controlsTouch','controlsKeyboard','controlsGamepad','controlsPause'].map(key=>`<p>${esc(t(key))}</p>`).join('')}</div>${button('help-back',icon('back')+esc(t('backPause')),'primary-button')}`;
    if(type==='result') {const victory=f?.result?.outcome==='victory';return `${heading('',t(victory?'resultWin':'resultLoss'),t(victory?'resultWinBody':'resultLossBody'))}<dl class="result-stats">${[[t('resultTime'),timeText(f?.result?.at ?? f?.now)],[t('resultKills'),numberText(amount(f,'kills'))],[t('resultWave'),`${numberText(f?.wave?.index)} / ${numberText(f?.wave?.total??5)}`],[t('resultSummons'),numberText(f?.roster?.summonCount)],[t('resultGrowth'),numberText(f?.progression?.acquired?.length)]].map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${f.defeatReward?`<p class="result-note">${esc(t('trialReward',{n:f.defeatReward}))}</p>`:''}${f.shop?shopMarkup(state):''}${button('again',esc(t('home'))+icon('arrow'),'primary-button home-button','data-command data-key="again"')}`;}
    return `${heading('',t('errorTitle'),t('errorBody'))}<details class="error-details"><summary>${esc(t('errorDetails'))}</summary><p id="error-details"></p></details>${button('retry',icon('refresh')+esc(t('retry')),'primary-button','data-key="retry"')}`;
  }

  updateChoices(state) {
    const c=state.frame?.choice;if(!c)return;
    const selected=c.selected??[], locked=c.locked??[], candidates=c.candidates??[];
    const waiting=!!c.attempt;
    text(this.dialog.querySelector('#choice-instruction'),c.doubleEntitled?t('choiceCounter',{n:selected.length}):t('choicesSingle'));
    for(const card of candidates){
      const node=this.dialog.querySelector(`[data-card-id="${CSS.escape(card.id)}"]`);if(!node)continue;
      node.classList.toggle('is-selected',selected.includes(card.id));node.classList.toggle('is-locked',locked.includes(card.id));
      node.querySelector('.card-main').setAttribute('aria-pressed',String(selected.includes(card.id)));
      const lock=node.querySelector('.card-lock');lock.setAttribute('aria-pressed',String(locked.includes(card.id)));
      lock.setAttribute('aria-label',t(locked.includes(card.id)?'unlockAria':'lockAria',{name:cardText(card).name}));
      lock.innerHTML=icon(locked.includes(card.id)?'lock':'unlock');
      node.querySelector('.card-main').disabled=state.busy||waiting;lock.disabled=state.busy||waiting;
    }
    this.dialog.querySelector('#short-pool').hidden=candidates.length===0 || candidates.length===3;
    const refresh=this.dialog.querySelector('[data-action="choice-upgrade"]');
    text(this.dialog.querySelector('#refresh-label'),t(c.doubleEntitled?'refreshUnlocked':'beginUpgrade'));
    refresh.hidden=waiting||(!c.doubleEntitled&&candidates.length<2);
    refresh.disabled=state.busy || waiting || (c.doubleEntitled&&Boolean(c.refreshReason));
    const hint=waiting?t('adCheck'):c.refreshReason==='no_replaceable_slot'?t('unlockFirst'):
      c.refreshReason==='no_legal_replacements'?t('noOther'):candidates.length>1?t('keepHint'):'';
    text(this.dialog.querySelector('.refresh-hint'),[c.invalidatedIds?.length?t('expiredCard'):'',hint].filter(Boolean).join(' '));
    this.dialog.querySelector('[data-action="confirm"]').disabled=state.busy||waiting||!selected.length||selected.length>(c.doubleEntitled?2:1);
    for(const b of this.dialog.querySelectorAll('[data-action="defer"]'))b.disabled=state.busy;
  }

  updateSettings(state) {
    const s=state.settings;
    for(const node of this.dialog.querySelectorAll('[data-action="training-preview"]')){
      node.setAttribute('aria-pressed',String(Number(node.dataset.count)===(state.trainingPreview??0)));
    }
    this.dialog.querySelector('[data-action="text-normal"]').setAttribute('aria-pressed',String(!s.largeText));
    this.dialog.querySelector('[data-action="text-large"]').setAttribute('aria-pressed',String(s.largeText));
    for(const [action,on] of [['motion-toggle',s.reduceMotion],['palette-toggle',s.alternatePalette]]){
      const node=this.dialog.querySelector(`[data-action="${action}"]`);node.setAttribute('aria-checked',String(on));node.setAttribute('aria-label',t(action==='motion-toggle'?'reducedMotion':'alternatePalette'));text(node,t(on?'enabled':'disabled'));
    }
  }

  announce(message) { text(this.root.querySelector('#announcer'),message); }
  toast(message) {
    const node=this.root.querySelector('#toast');
    if(this.dialogType){text(node,'');node.hidden=true;const local=this.dialog.querySelector('.dialog-feedback');if(local){text(local,message);local.hidden=!message;}return;}
    text(node,message);node.hidden=!message;
  }
  drag(unit,x,y,targetSlot) {
    const ghost=this.root.querySelector('#drag-ghost');ghost.hidden=!unit;
    for(const slot of this.slots)slot.classList.toggle('is-drag-over',Number(slot.dataset.slot)===targetSlot && Boolean(unit));
    if(!unit)return;
    ghost.dataset.god=unit.god;ghost.innerHTML=godPortrait(unit.god);
    ghost.style.left=`${x}px`;ghost.style.top=`${y}px`;
  }
}

function loadout(shop,state){
  const warning=state.storageWarning||state.frame?.marketWarning?`<p class="result-note">${esc(t('profileWarning'))}</p>`:'';
  if(!shop)return warning;
  const items=shop.items.filter(i=>shop.inventory[i.kind].includes(i.id));
  if(!items.length)return warning;
  return warning+`<section class="loadout"><b>${t('dayLoadout')}</b><small>${t('bagNote')}</small><div>${items.map(i=>esc(i.name)+(i.implemented?'':' · '+t('notActive'))).join('　')}</div></section>`;
}

function battleLoadout(daily){
  if(!daily || !(daily.active.length+daily.passive.length))return '';
  return `<section class="loadout"><b>${t('passiveLine')}</b>${[...daily.active,...daily.passive].map(i=>`<p>${esc(i.name)} · ${esc(i.implemented?i.description:t('notActive'))}</p>`).join('')}${daily.active.length?`<p>${t('itemHint')}</p>`:''}${daily.bonusCoins?`<p>${t('walletBonus',{n:daily.bonusCoins})}</p>`:''}</section>`;
}
