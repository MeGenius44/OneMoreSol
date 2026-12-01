// index.js - the page code.
// It handles clicks and draws the "game" object on the page.
// The rules are in game.js. The numbers and texts are in data.js.
//
// How a turn works on the page:
//   1. The player clicks cards. They go into "plan" (nothing is played yet).
//   2. The player clicks End turn. The cards in "plan" are played one by one,
//      with a short pause and an animation for each.
//   3. Then the turn ends and the next event appears.

const CARD_IDS = ['research', 'chargeBackup', 'greenhouse', 'shelter', 'explore', 'crank'];
const POPUP_IDS = ['sourcesPopup', 'earthPopup', 'solReportPopup', 'upgradePopup', 'endPopup', 'menuPopup', 'endConfirmPopup', 'missionLogPopup'];
const CARD_DELAY = 700;         // milliseconds between two cards being played

// When a meter starts to flash red.
const LOW_HEALTH = 30;          // health at or below this
const LOW_POWER = 15;           // power plus backup at or below this
const HIGH_DOSE = 75;           // radiation at or above this

const startscreen = document.querySelector('.startscreen');
const gamescreen = document.querySelector('.gamescreen');

let plan = [];                  // ids of the cards picked for this turn, in order
let playedFromPlan = 0;         // how many cards of the plan have been played so far
let busy = false;               // true while the picked cards are being played
let shownSceneImage = 'assets/game_day1.png';
let shownMeters = null;         // the meter values drawn last time, to spot changes

function byId(id) {
    return document.querySelector("#" + id);
}

function showStartScreen() {
    hidePopups();
    gamescreen.classList.remove('active');
    startscreen.classList.add('active');
}

function showGameScreen() {
    startscreen.classList.remove('active');
    gamescreen.classList.add('active');
}

function showPopup(popupId) {
    hidePopups();
    byId(popupId).classList.add('active');
}

function hidePopups() {
    for (let i = 0; i < POPUP_IDS.length; i++) {
        byId(POPUP_IDS[i]).classList.remove('active');
    }
}

// Starts a CSS animation on an element. It can be started again and again.
function playAnimation(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;       // makes the browser forget the old animation
    element.classList.add(className);
}

// Shows a short message that floats up over the picture of the base.
function showToast(text) {
    if (text === '') {
        return;
    }
    setIconText(byId('toast'), text);
    playAnimation(byId('toast'), 'show');
}


// Sets how full a bar is.
function setBar(fillId, value, max) {
    let percent = (value / max) * 100;
    if (percent < 0) {
        percent = 0;
    }
    if (percent > 100) {
        percent = 100;
    }
    byId(fillId).style.width = percent + '%';
}

// Replaces the content of a <ul> with one <li> per line.
function fillList(listId, lines) {
    const list = byId(listId);
    list.innerHTML = '';
    for (let i = 0; i < lines.length; i++) {
        const item = document.createElement('li');
        setIconText(item, lines[i]);
        list.appendChild(item);
    }
}

// Adds a fact with its source to a <ul>.
function addFact(list, text, fact, source) {
    const item = document.createElement('li');
    if (text !== '') {
        const main = document.createElement('div');
        main.textContent = text;
        item.appendChild(main);
    }
    const factLine = document.createElement('div');
    factLine.className = 'fact';
    factLine.textContent = 'Real fact: ' + fact;
    item.appendChild(factLine);
    const sourceLine = document.createElement('div');
    sourceLine.className = 'source';
    sourceLine.textContent = 'Source: ' + source;
    item.appendChild(sourceLine);
    list.appendChild(item);
}

// Shows +5 or -5.
function signed(number) {
    const rounded = Math.round(number);
    if (rounded > 0) {
        return '+' + rounded;
    }
    return '' + rounded;
}

// "Extreme", "Strong", "Fading" or "Weak", from how many times normal the radiation is.
function getStormWord(multiple) {
    for (let i = 0; i < STORM_WORDS.length; i++) {
        if (multiple >= STORM_WORDS[i].from) {
            return STORM_WORDS[i].word;
        }
    }
    return '';
}

function countInPlan(cardId) {
    let count = 0;
    for (let i = 0; i < plan.length; i++) {
        if (plan[i] === cardId) {
            count++;
        }
    }
    return count;
}

// The power that is left after every picked card is paid.
// Returns -1 when the cards cannot be paid in this order.
function getPlanPower() {
    let left = game.power + game.backup;
    for (let i = playedFromPlan; i < plan.length; i++) {
        if (left < CARDS[plan[i]].cost) {
            return -1;
        }
        left -= CARDS[plan[i]].cost;
        if (plan[i] === 'crank') {
            left += CONFIG.crankPower;
        }
    }
    return left;
}

// Returns '' when one more of this card can be picked, or the reason why not.
function whyCannotPick(cardId) {
    if (busy) {
        return 'Your cards are being played...';
    }
    const blocked = whyCardBlocked(cardId);
    if (blocked !== '') {
        return blocked;
    }
    if (CARDS[cardId].oncePerTurn && countInPlan(cardId) > 0) {
        return 'Only once per turn.';
    }
    if (cardId === 'greenhouse' && game.mealsThisSol + countInPlan('greenhouse') >= CONFIG.mealsPerSol) {
        return 'The crew is full for this sol.';
    }
    if (getPlanPower() < CARDS[cardId].cost) {
        return 'Not enough power.';
    }
    return '';
}

function pickCard(cardId, fromKeyboard) {
    if (busy) {
        return;
    }

    if (!fromKeyboard && Date.now() - lastUnpickTime < 350) {
        return;
    }

    // Clicking a once-per-turn card again takes it back.
    if (CARDS[cardId].oncePerTurn && countInPlan(cardId) > 0) {
        unpickCard(cardId);
        return;
    }
    if (whyCannotPick(cardId) !== '') {
        playAnimation(byId(cardId), 'refused');
        playSound('nope');
        return;
    }
    plan.push(cardId);
    playSound('pick');
    render();
    playAnimation(byId(cardId), 'picked');
}

// Takes the last picked copy of a card out of the plan.
function unpickCard(cardId) {
    if (busy) {
        return;
    }
    const index = plan.lastIndexOf(cardId);
    if (index !== -1) {
        plan.splice(index, 1);
        lastUnpickTime = Date.now();
        playSound('unpick');
        trimPlan();
        render();
    }
}

// Drops cards from the end of the plan until the rest can be paid.
function trimPlan() {
    while (plan.length > 0 && getPlanPower() < 0) {
        plan.pop();
    }
}

function clearPlan() {
    if (!busy) {
        plan = [];
        render();
    }
}

function playNextCard() {
    if (playedFromPlan >= plan.length || game.phase !== 'choose') {
        finishTurnOnPage();
        return;
    }
    const cardId = plan[playedFromPlan];
    const newsBefore = game.cardNews.length;
    const played = playCard(cardId);
    playedFromPlan++;
    render();
    if (played) {
        playAnimation(byId(cardId), 'played');
        playSound('play');
        showToast(game.cardNews.slice(newsBefore).join(' '));
    }
    setTimeout(playNextCard, CARD_DELAY);
}

function finishTurnOnPage() {
    plan = [];
    playedFromPlan = 0;
    if (game.phase === 'choose') {
        endTurn();
    }
    busy = false;
    render();
    playAnimation(byId('eventBox'), 'appear');
    if (game.phase === 'choose') {
        playSound('turn');
    }
}

function startNewMission() {
    const seed = Date.now() % 1000000;
    plan = [];
    playedFromPlan = 0;
    busy = false;
    shownMeters = null;
    shownEventKey = '';
    startMission(seed);
    hidePopups();
    showGameScreen();
    render();
    playAnimation(byId('eventBox'), 'appear');

    // Show the player that the base and Pip can be tapped (not during the training).
    setTimeout(function () {
        if (!intro.training) {
            pulseHotspots();
        }
    }, 1800);

    shownQuestDone = {};
    crateWasShown = false;
    shownBrokenKey = '';
}

// Where the yellow warning sits for each broken card (percent of the picture)
const BROKEN_SPOTS = {
    research:     { x: 29, y: 73 },
    chargeBackup: { x: 85, y: 50 },
    greenhouse:   { x: 76, y: 19 },
    shelter:      { x: 68, y: 48 },
    explore:      { x: 36, y: 64 }
};
let shownBrokenKey = '';

function renderBrokenMarks() {
    const broken = [];
    for (const cardId in game.effects.locked) {
        if (game.effects.locked[cardId] > 0) {
            broken.push(cardId);
        }
    }
    const key = broken.join(',');
    if (key === shownBrokenKey) {
        return;
    }
    shownBrokenKey = key;
    byId('scene').querySelectorAll('.broken-mark').forEach(function (mark) {
        mark.remove();
    });
    broken.forEach(function (cardId) {
        const spot = BROKEN_SPOTS[cardId];
        const mark = document.createElement('div');
        mark.className = 'broken-mark';
        mark.title = CARDS[cardId].name + ' is broken';
        mark.style.left = spot.x + '%';
        mark.style.top = spot.y + '%';
        mark.innerHTML = iconHtml('warning');
        byId('scene').appendChild(mark);
    });
}

function render() {
    renderTop();
    renderMeters();
    renderScene();
    renderAtmosphere();
    renderUpgradeBadges();
    renderBrokenMarks();
    renderQuests();
    renderAirdrop();
    renderEvent();
    renderCards();
    renderPlan();
    renderPopupForPhase();
}

function renderTop() {
    byId('solText').textContent = 'Sol ' + game.sol + ' / ' + CONFIG.sols;
    byId('turnText').textContent = 'Turn ' + game.turn + ' / ' + CONFIG.turnsPerSol;
    setIconText(byId('timeText'), isNight() ? '[moon] Night' : '[sun] Day');
    gamescreen.classList.toggle('night', isNight());

    // One square for every turn of this sol. The last one is the night.
    const track = byId('turnTrack');
    track.innerHTML = '';
    for (let turn = 1; turn <= CONFIG.turnsPerSol; turn++) {
        const square = document.createElement('span');
        square.className = 'turn-pip';
        if (turn === CONFIG.turnsPerSol) {
            square.className += ' night';
        }
        if (turn < game.turn) {
            square.className += ' done';
        } else if (turn === game.turn) {
            square.className += ' now';
        }
        square.innerHTML = iconHtml(turn === CONFIG.turnsPerSol ? 'moon' : 'sun');
        track.appendChild(square);
    }

    // The ticker shows a real fact. It changes every turn.
    const factKeys = Object.keys(FACTS);
    const fact = FACTS[factKeys[getTurnNumber() % factKeys.length]];
    let ticker = isNight() ? 'Night: the solar panels are asleep' : 'Day: the solar panels are charging';
    ticker += ' • Storm data: ' + getDataLabel();
    ticker += ' • Did you know? ' + fact.text;
    byId('tickerText').textContent = ticker;
}

function renderMeters() {
    const cost = getDiscoveryCost();
    let scienceText = game.science + ' / ' + cost;
    if (game.science >= cost) {
        scienceText += ' - discovery tonight!';
    }
    if (game.health < game.solMinHealth) {
        game.solMinHealth = game.health;    // for the Mission Log "closest call"
    }
    byId('scienceText').textContent = scienceText;
    setBar('scienceFill', game.science, cost);
    // One star for every discovery of the goal: full when made, empty when still to do.
    let stars = '';
    for (let i = 0; i < Math.max(CONFIG.discoveriesToWin, game.discoveries); i++) {
        stars += i < game.discoveries ? '[science]' : '[starEmpty]';
    }
    setIconText(byId('discoveryText'), 'Discoveries: ' + stars + '  ' + game.discoveries + ' / ' + CONFIG.discoveriesToWin);

    byId('healthText').textContent = Math.max(0, game.health) + ' / ' + game.stats.healthMax;
    setBar('healthFill', game.health, game.stats.healthMax);

    byId('powerText').textContent = game.power + ' / ' + game.stats.batteryMax;
    setBar('powerFill', game.power, game.stats.batteryMax);
    byId('backupText').textContent = game.backup + ' / ' + CONFIG.backupMax;
    setBar('backupFill', game.backup, CONFIG.backupMax);

    let doseText = Math.round(game.dose) + ' / ' + CONFIG.doseLimit;
    if (game.dose >= CONFIG.doseLimit) {
        doseText += ' [warning] over the safe limit!';
    }
    setIconText(byId('doseText'), doseText);
    setBar('doseFill', game.dose, CONFIG.doseLimit);

    // A meter that is in trouble flashes red.
    byId('healthStat').classList.toggle('danger', game.health <= LOW_HEALTH);
    byId('powerStat').classList.toggle('danger', game.power + game.backup <= LOW_POWER);
    byId('doseStat').classList.toggle('danger', game.dose >= HIGH_DOSE);

    // A meter that changed since the last drawing bounces and shows a small +/- tag.
    const now = { science: game.science, health: game.health, power: game.power, backup: game.backup, dose: Math.round(game.dose) };
    if (shownMeters !== null) {
        if (now.science > shownMeters.science) {
            playSound('science');
        }
        if (now.health < shownMeters.health) {
            playSound('hurt');
            if (shownMeters.health - now.health >= 15) {
                shakeScene(2, 250);
            }
        }
        if (now.science !== shownMeters.science) {
            playAnimation(byId('scienceStat'), 'changed');
            showDelta('scienceStat', now.science - shownMeters.science, true, '');
        }
        if (now.health !== shownMeters.health) {
            playAnimation(byId('healthStat'), 'changed');
            showDelta('healthStat', now.health - shownMeters.health, true, '');
        }
        if (now.power !== shownMeters.power || now.backup !== shownMeters.backup) {
            playAnimation(byId('powerStat'), 'changed');
        }
        if (now.power !== shownMeters.power) {
            showDelta('powerStat', now.power - shownMeters.power, true, '');
        }
        if (now.backup !== shownMeters.backup) {
            showDelta('powerStat', now.backup - shownMeters.backup, true, ' backup');
        }
        if (now.dose !== shownMeters.dose) {
            playAnimation(byId('doseStat'), 'changed');
            showDelta('doseStat', now.dose - shownMeters.dose, false, '');   // more radiation is bad
        }
    }
    shownMeters = now;
}

// A small tag like "-12" or "+20 backup" that floats up from a meter and fades.
function showDelta(statId, amount, goodWhenUp, suffix) {
    if (Math.round(amount) === 0) {
        return;
    }
    const stat = byId(statId);
    const tag = document.createElement('span');
    tag.className = 'delta ' + ((amount > 0) === goodWhenUp ? 'good' : 'bad');
    tag.textContent = signed(amount) + suffix;
    // Several tags at once (a card plus its side effects) sit side by side, not on top of each other.
    tag.style.right = (8 + stat.querySelectorAll('.delta').length * 62) + 'px';
    stat.appendChild(tag);
    setTimeout(function () {
        tag.remove();
    }, 1400);
}

function renderScene() {
    // Day or night picture. Only change it when needed, so it does not flicker.
    const image = isNight() ? 'assets/game_night1.png' : 'assets/game_day1.png';
    if (image !== shownSceneImage) {
        byId('sceneImage').src = image;
        shownSceneImage = image;
        playAnimation(byId('sceneImage'), 'fade-in');
    }

    // Storm and dust effects on top of the picture.
    let effect = 'scene-effect';
    if (game.event.id == 'solarStorm') {
        effect += ' storm';
    }
    if (game.effects.dustTurns > 0) {
        effect += ' dust';
    }
    if (game.event.id === 'coldSnap' || game.event.extra === 'coldSnap') {
        effect += ' cold';
    }

    byId('sceneEffect').className = effect;
    byId('dustLayer').classList.toggle('fierce', game.event.id === 'solarStorm');


    // Small labels for everything that is active right now.
    const badges = [];
    if (game.effects.shelterTurns > 0) {
        badges.push('[shelter] In shelter: ' + turnsText(game.effects.shelterTurns));
    }
    if (game.effects.dustTurns > 0) {
        badges.push('[dust] Dust: ' + turnsText(game.effects.dustTurns));
    }
    if (game.event.id === 'coldSnap' || game.event.extra === 'coldSnap') {
        badges.push('[cold] Freezing night');
    }
    for (const cardId in game.effects.locked) {
        if (game.effects.locked[cardId] > 0) {
            badges.push('[fault] ' + CARDS[cardId].name + ' broken: ask Earth');
        }
    }
    if (game.effects.sparePart) {
        badges.push('[crate] Spare part ready');
    }
    if (game.effects.researchBoost) {
        badges.push('[science] Science tip ready');
    }
    if (game.earth.pending !== null) {
        badges.push('[time] Waiting for Earth');
    }
    if (game.earth.forecast !== null) {
        badges.push('[telescope] Next turn: ' + getEventInfo(game.earth.forecast.eventId).name);
    }

    const box = byId('badges');
    box.innerHTML = '';
    for (let i = 0; i < badges.length; i++) {
        const badge = document.createElement('span');
        badge.className = 'badge';
        setIconText(badge, badges[i]);
        box.appendChild(badge);
    }
}

function renderEvent() {
    const event = game.event;
    const info = getEventInfo(event.id);
    const isDanger = event.id === 'flareWarning' || event.id === 'solarStorm';

    let name = info.name;
    let text = info.text;
    if (event.id === 'solarStorm') {
        name = getStormWord(event.multiple) + ' solar storm';
        text += ' Radiation is ' + event.multiple + ' times normal.';
    }
    byId('eventIcon').innerHTML = iconHtml(info.icon);
    byId('eventName').textContent = name;
    byId('eventText').textContent = text;

    // Events from the real data show where they come from.
    let label = '';
    if (event.label !== undefined) {
        label = event.label;
        if (event.date !== '') {
            label += ' · ' + event.date;
        }
    }
    byId('eventLabel').textContent = label;

    byId('eventBox').classList.toggle('danger', isDanger);
    fillList('eventNews', game.eventNews);
}

// The cost and gain line of a card, for example "[power] -15   [science] +10" (icons, see js/icons.js).
function getCardCostText(cardId) {
    const cost = CARDS[cardId].cost;
    if (cardId === 'research') {
        let gain = game.stats.researchScience;
        if (game.effects.researchBoost) {
            gain = Math.round(gain * CONFIG.scienceTipMultiplier);
        }
        if (game.effects.shelterTurns > 0) {
            gain = Math.max(1, Math.round(gain * CONFIG.shelterResearchMultiplier));
            return '[power] -' + cost + '   [science] +' + gain + ' (slow in shelter)';
        }
        return '[power] -' + cost + '   [science] +' + gain;
    }
    if (cardId === 'chargeBackup') {
        return '[power] -' + cost + '   [backup] +' + CONFIG.chargeBackupGain;
    }
    if (cardId === 'greenhouse') {
        return '[power] -' + cost + '   [health] +' + game.stats.greenhouseHeal + '   meals ' + game.mealsThisSol + '/' + CONFIG.mealsPerSol;
    }
    if (cardId === 'shelter') {
        return '[power] -' + cost + '   [shelter] ' + CONFIG.shelterTurns + ' safe turns';
    }
    if (cardId === 'explore') {
        let prize = '[prize] ?';
        if (isScanValid()) {
            for (let i = 0; i < EXPLORE_RESULTS.length; i++) {
                if (EXPLORE_RESULTS[i].id === game.nextExplore) {
                    prize = '[prize] ' + EXPLORE_RESULTS[i].name;
                }
            }
        }
        return '[power] -' + cost + '   [radiation] +' + CONFIG.doseOutside + '   ' + prize;
    }
    return '[power] +' + CONFIG.crankPower + '   [health] -' + CONFIG.crankHealthCost + '   [warning] last resort';
}

function renderCards() {
    for (let i = 0; i < CARD_IDS.length; i++) {
        const cardId = CARD_IDS[i];
        const element = byId(cardId);
        const reason = whyCannotPick(cardId);
        const count = countInPlan(cardId);

        element.querySelector('.card-name').textContent = CARDS[cardId].name;
        setIconText(element.querySelector('.card-cost'), getCardCostText(cardId));
        setIconText(element.querySelector('.card-note'), reason === '' ? CARDS[cardId].text : 'Not now: ' + reason);

        // Picked cards are highlighted and show how many times they were picked.
        element.classList.toggle('selected', count > 0);
        element.classList.toggle('disabled', reason !== '' && count === 0);
        element.querySelector('.card-count').textContent = count > 0 ? '×' + count : '';
        element.querySelector('.card-minus').style.display = (count > 0 && !busy) ? 'block' : 'none';
    }

    // The Call Earth button.
    let earthReason = whyCannotCallEarth();
    if (earthReason === '' && busy) {
        earthReason = 'Your cards are being played...';
    }
    if (earthReason === '' && getPlanPower() < CONFIG.callEarthCost) {
        earthReason = 'Your picked cards use all the power.';
    }
    setIconText(byId('earthCost'), '[power] -' + CONFIG.callEarthCost + '   [time] answer in 1-2 turns');
    byId('callEarth').classList.toggle('disabled', earthReason !== '');
    byId('earthNote').textContent = earthReason === '' ? (anythingBroken() ? 'Something is broken! Ask for Repair help.' : 'Ask Mission Control for help.') : 'Not now: ' + earthReason;
}

// The list of picked cards, the safety preview and the End turn button.
function renderPlan() {
    const list = byId('planList');
    list.innerHTML = '';
    for (let i = 0; i < plan.length; i++) {
        const chip = document.createElement('span');
        chip.className = 'plan-chip';
        if (i < playedFromPlan) {
            chip.className += ' done';
        }
        if (!busy) {
            chip.classList.add('editable');
            chip.title = 'Click to take this card out of your plan';
            chip.addEventListener('click', function () {
                removeFromPlan(i);
            });
            if (i > 0) {
                const earlier = document.createElement('button');
                earlier.type = 'button';
                earlier.className = 'chip-move';
                earlier.textContent = '‹';
                earlier.title = 'Play this card earlier';
                earlier.setAttribute('aria-label', 'Play ' + CARDS[plan[i]].name + ' earlier');
                earlier.addEventListener('click', function (event) {
                    event.stopPropagation();        // do not also remove the card
                    moveChipEarlier(i);
                });
                chip.appendChild(earlier);
            }
        }
        const label = document.createElement('span');
        label.textContent = (i + 1) + '. ' + CARDS[plan[i]].name;
        chip.appendChild(label);
        if (!busy) {
            const cross = document.createElement('span');
            cross.className = 'chip-x';
            cross.textContent = '×';
            cross.setAttribute('aria-hidden', 'true');
            chip.appendChild(cross);
        }
        list.appendChild(chip);
    }
    if (plan.length === 0) {
        list.textContent = 'No cards picked. Click a card to pick it.';
    }

    const left = getPlanPower();
    const short = left + getSolarIncome() < CONFIG.lifeSupportCost;
    let powerText = '[power] Power after your cards: ' + Math.max(0, left);
    if (short) {
        powerText += '   [warning] Life support needs ' + CONFIG.lifeSupportCost + '!';
    }
    setIconText(byId('planPower'), powerText);
    byId('planPower').classList.toggle('warn', short);

    // The safety preview (at most 3 lines, the dangerous ones first)
    const preview = byId('planPreview');
    preview.innerHTML = '';
    if (!busy) {
        getTurnPreview().slice(0, 3).forEach(function (line) {
            const item = document.createElement('li');
            item.className = line.level;
            setIconText(item, line.text);
            preview.appendChild(item);
        });
    }

    byId('clearPlanButton').style.display = (plan.length > 0 && !busy) ? 'inline-block' : 'none';

    const button = byId('endTurnButton');
    // The button glows when cards are picked and waiting to be played.
    button.classList.toggle('ready', plan.length > 0 && !busy);
    if (busy) {
        button.textContent = 'Playing your cards...';
    } else if (plan.length === 0) {
        button.textContent = 'End turn →';
    } else if (plan.length === 1) {
        button.textContent = 'Play 1 card and end turn →';
    } else {
        button.textContent = 'Play ' + plan.length + ' cards and end turn →';
    }
    button.disabled = busy || game.phase !== 'choose';
}

const dustLayer = byId('dustLayer');

for (let i = 0; i < 50; i++) {
    const dust = document.createElement('span');
    dust.classList.add('dust');

    dust.style.top  = Math.random() * 100 + "%";
    dust.style.left = (Math.random() * 100 - 20) + "%";
    dust.style.animationDuration = (0.8 + Math.random() * 1.7) + "s";   

    dust.style.animationDelay = (-Math.random() * 6) + "s";
    dust.style.width = (10 + Math.random() * 30) + "px";

    dustLayer.appendChild(dust);
}

const coldLayer = byId('coldLayer');

for (let i = 0; i < 45; i++) {
    const flake = document.createElement('span');
    flake.classList.add('flake');

    const size = 2 + Math.random() * 3;
    flake.style.left = Math.random() * 100 + '%';
    flake.style.width = size + 'px';
    flake.style.height = size + 'px';
    flake.style.animationDuration = (3 + Math.random() * 4) + 's';
    flake.style.animationDelay = (-Math.random() * 7) + 's';

    coldLayer.appendChild(flake);
}

function renderPopupForPhase() {
    if (game.phase === 'solReport') {
        fillSolReport();
        showPopup('solReportPopup');
    } else if (game.phase === 'upgrade') {
        fillUpgradeChoices();
        showPopup('upgradePopup');
        playSound('fanfare');
    } else if (game.phase === 'ended') {
        fillEndPopup();
        showPopup('endPopup');
        playSound(game.result === 'evacuated' ? 'sad' : 'fanfare');
    }
}

function getSolTips(report) {
    const tips = [];
    if (anythingBroken()) {
        tips.push('[fault] Something is broken. Press E and pick Repair help.');
    }
    if (report.stormTomorrow) {
        tips.push('[shelter] A storm may come. Keep ' + CARDS.shelter.cost + ' power free for Take shelter.');
    }
    if (game.health <= LOW_HEALTH + 20) {
        tips.push('[health] Health is low. Play Greenhouse (up to ' + CONFIG.mealsPerSol + ' meals each sol).');
    }
    if (game.power + game.backup <= 40) {
        tips.push('[power] Power is low. Charge the backup on a sunny turn.');
    }
    if (game.dose >= 50) {
        tips.push('[radiation] Radiation is ' + Math.round(game.dose) + ' / ' + CONFIG.doseLimit + '. Shelter in every storm and skip Explore.');
    }
    const need = getDiscoveryCost() - game.science;
    if (!report.discovery && need > 0) {
        tips.push('[science] About ' + Math.ceil(need / Math.max(1, game.stats.researchScience)) + ' more Research cards to the next discovery.');
    }
    return tips.slice(0, 3);
}

function fillSolReport() {
    const report = game.solReport;
    const today = game.history[game.history.length - 1];
    byId('reportTitle').textContent = 'Sol ' + report.sol + ' report';
    byId('reportCommander').textContent = 'Commander ' + intro.callsign + ':';

    const lines = [];
    if (today !== undefined) {
        const info = getEventInfo(today.event);
        lines.push('[' + (info !== null ? info.icon : 'calm') + '] Biggest event: ' + (info !== null ? info.name : 'a quiet sol'));
        lines.push('[health] Lowest health today: ' + today.minHealth);
    }
    lines.push('[health] Health: ' + signed(report.healthChange) + ' (now ' + Math.round(game.health) + ' / ' + game.stats.healthMax + ')');
    lines.push('[power] Power: ' + signed(report.powerChange) + ' (now ' + Math.round(game.power + game.backup) + ')');
    lines.push('[radiation] Radiation: ' + signed(report.doseChange) + ' (now ' + Math.round(game.dose) + ' / ' + CONFIG.doseLimit + ')');
    lines.push('[science] Science earned: ' + signed(report.scienceEarned));
    if (report.meals === 0) {
        lines.push('[health] Nobody ate fresh food. Hunger cost ' + CONFIG.hungerPerSol + ' health.');
    } else {
        lines.push('[health] The crew ate ' + report.meals + ' fresh meal(s), but still got hungry: -' + CONFIG.hungerPerSol + ' health.');
    }
    if (report.leak > 0) {
        lines.push('[backup] The backup battery leaked ' + report.leak + ' power.');
    }
    if (report.discovery) {
        lines.push('[science] You made a discovery! Pick an upgrade next.');
    } else if (report.bonusDraft) {
        lines.push('[science] Quest reward: pick a RARE upgrade next!');
    } else {
        lines.push('[science] Next discovery: ' + game.science + ' / ' + getDiscoveryCost());
    }
    fillList('reportList', lines);

    const tips = getSolTips(report);
    byId('reportTipsTitle').hidden = tips.length === 0;
    fillList('reportTips', tips);

    if (report.stormTomorrow) {
        setIconText(byId('reportForecast'), '[warning] Forecast: the Sun is active. A solar storm may hit tomorrow. (' + getDataLabel() + ')');
    } else {
        setIconText(byId('reportForecast'), '[sun] Forecast: no solar storm tomorrow. (' + getDataLabel() + ')');
    }
}

function fillUpgradeChoices() {
    const box = byId('upgradeChoices');
    box.innerHTML = '';
    for (let i = 0; i < game.upgradeOffer.length; i++) {
        const upgrade = game.upgradeOffer[i];
        let effect = '+' + upgrade.value + ' ' + upgrade.text;
        if (upgrade.id === 'walls') {
            effect = upgrade.value + upgrade.text;
        }

        const button = document.createElement('button');
        button.className = 'choice ' + upgrade.rarity;
        button.textContent = upgrade.name + ' (' + upgrade.rarityName + '): ' + effect;
        button.addEventListener('click', function () {
            pickUpgrade(i);
            hidePopups();
            render();
            playAnimation(byId('eventBox'), 'appear');
        });
        box.appendChild(button);
    }
}

// Render the quests

let shownQuestDone = {};
let crateWasShown = false;

function renderQuests() {
    const quests = game.quests || {};
    byId('questBox').hidden = Object.keys(quests).length === 0;
    const list = byId('questList');
    list.innerHTML = '';
    QUESTS.forEach(function (def) {
        const quest = quests[def.id];
        if (quest === undefined) {
            return;
        }
        const item = document.createElement('li');
        setIconText(item, (quest.done ? '[science] ' : '[starEmpty] ') + def.name + ' ' + Math.min(quest.progress, def.goal) + '/' + def.goal + ': ' + def.reward);
        item.title = def.text;
        list.appendChild(item);
        if (quest.done && !shownQuestDone[def.id]) {
            shownQuestDone[def.id] = true;
            setTimeout(function () {
                showToast('[science] Quest done: ' + def.name + '! ' + def.reward);
                playSound('fanfare');
            }, 900);
        }
    });
}

function renderAirdrop() {
    const on = game.airdrop !== null && game.phase === 'choose';
    byId('airdropCrate').hidden = !on;
    if (crateWasShown && !on && !game.airdropTaken && game.phase !== 'ended') {
        showToast('[dust] The dust buried the supply pod.');
    }
    crateWasShown = on;
}

function setUpAirdrop() {
    const crate = document.createElement('button');
    crate.id = 'airdropCrate';
    crate.className = 'airdrop-crate';
    crate.hidden = true;
    crate.setAttribute('aria-label', 'Supply pod');
    crate.innerHTML = iconHtml('crate');
    crate.addEventListener('click', function () {
        if (busy) {
            return;
        }
        const text = collectAirdrop();
        if (text !== '') {
            playSound('fanfare');
            render();
            showToast(text);
        }
    });
    byId('scene').appendChild(crate);
}

// Upgrade badges on the base picture
const UPGRADE_ICONS = { lab: 'lab', solar: 'solar', battery: 'cell', greenhouse: 'sprout', medbay: 'medbay', walls: 'bricks' };
const RARITY_ORDER = ['common', 'rare', 'epic'];
let shownUpgradeCount = 0;

function renderUpgradeBadges() {
    // One chip per kind of upgrade. Two copies show "×2". The best rarity sets the colour.
    const groups = {};
    for (let i = 0; i < game.upgrades.length; i++) {
        const up = game.upgrades[i];
        if (groups[up.id] === undefined) {
            groups[up.id] = { name: up.name, count: 0, rank: 0 };
        }
        groups[up.id].count++;
        groups[up.id].rank = Math.max(groups[up.id].rank, RARITY_ORDER.indexOf(up.rarity));
    }

    const box = byId('upgradeBadges');
    box.innerHTML = '';
    for (const id in groups) {
        const group = groups[id];
        const chip = document.createElement('span');
        chip.className = 'upgrade-chip ' + RARITY_ORDER[group.rank];
        chip.dataset.id = id;
        chip.title = group.name + (group.count > 1 ? ' ×' + group.count : '');
        setIconText(chip, '[' + UPGRADE_ICONS[id] + ']' + (group.count > 1 ? '×' + group.count : ''));
        box.appendChild(chip);
    }

    // The newest upgrade pops in.
    if (game.upgrades.length > shownUpgradeCount) {
        const newest = game.upgrades[game.upgrades.length - 1];
        const chip = box.querySelector('[data-id="' + newest.id + '"]');
        if (chip !== null) {
            playAnimation(chip, 'new');
        }
    }
    shownUpgradeCount = game.upgrades.length;

    // The base glows a little more with every upgrade (see .scene in the CSS below).
    byId('scene').style.setProperty('--tier', Math.min(game.upgrades.length, 10));
}

// The names behind the storm data, for example "Daniel Matthia, NASA DONKI.
function getSourceNames() {
    const sources = (STORM_DATA.meta !== undefined && Array.isArray(STORM_DATA.meta.sources)) ? STORM_DATA.meta.sources : [];
    const names = [];
    for (let i = 0; i < sources.length; i++) {
        names.push(sources[i].authors !== undefined ? sources[i].authors : sources[i].name);
    }
    return names.join('; ');
}

function fillEndPopup() {
    if (game.result === 'success') {
        byId('endTitle').textContent = 'Mission success!';
        byId('endText').textContent = 'The crew is safe and made ' + game.discoveries + ' discoveries. Amazing work!';
    } else if (game.result === 'survived') {
        byId('endTitle').textContent = 'The crew is safe!';
        byId('endText').textContent = 'You survived all 10 sols. The science goal needs ' + CONFIG.discoveriesToWin + ' discoveries. You made ' + game.discoveries + '.';
    } else {
        byId('endTitle').textContent = 'The crew flies home early';
        byId('endText').textContent = 'Everyone is safe. You kept the base going until sol ' + game.sol + '. Try again!';
    }

    setIconText(byId('endStats'), 'Sol ' + game.sol + ' / ' + CONFIG.sols
        + '   [science] ' + game.discoveries + ' discoveries'
        + '   [radiation] ' + Math.round(game.dose) + ' / ' + CONFIG.doseLimit
        + '   [health] ' + Math.max(0, game.health));

    fillTimeline();

    // The real story behind the storm, once the player has seen it.
    const story = byId('endStory');
    if (game.sawStorm) {
        story.textContent = STORM_STORY
            .replace('{title}', STORM_DATA.meta.title)
            .replace('{multiple}', getPeakMultiple())
            .replace('{source}', getSourceNames());
        story.style.display = 'block';
    } else {
        story.style.display = 'none';
    }

    const debrief = getDebrief();
    const list = byId('endDebrief');
    list.innerHTML = '';
    for (let i = 0; i < debrief.length; i++) {
        addFact(list, debrief[i].text, debrief[i].fact, debrief[i].source);
    }
    byId('endDebriefTitle').style.display = debrief.length > 0 ? 'block' : 'none';
}

function fillSources() {
    const meta = STORM_DATA.meta !== undefined ? STORM_DATA.meta : {};
    byId('sourcesData').textContent = 'Storm data: ' + getDataLabel() + ' (saved real data, not live). ' + (meta.title !== undefined ? meta.title + '.' : '');

    // Where the storm data comes from, with links.
    const sources = Array.isArray(meta.sources) ? meta.sources : [];
    const list = byId('dataSources');
    for (let i = 0; i < sources.length; i++) {
        const item = document.createElement('li');
        const url = String(sources[i].url);
        if (url.indexOf('https://') === 0 || url.indexOf('http://') === 0) {
            const link = document.createElement('a');
            link.href = url;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = sources[i].name;
            item.appendChild(link);
        } else {
            item.textContent = sources[i].name;
        }
        if (sources[i].authors !== undefined) {
            const authors = document.createElement('div');
            authors.className = 'source';
            authors.textContent = sources[i].authors;
            item.appendChild(authors);
        }
        list.appendChild(item);
    }

    // How the game simplifies the real data.
    const notes = [];
    for (let i = 0; i < DATA_NOTES.length; i++) {
        notes.push(DATA_NOTES[i].replace('{scale}', CONFIG.stormDoseScale));
    }
    if (meta.doseNote !== undefined) {
        notes.push(meta.doseNote);
    }
    fillList('dataNotes', notes);

    for (const key in FACTS) {
        addFact(byId('sourcesList'), '', FACTS[key].text, FACTS[key].source);
    }
}

function showRandomFact() {
    const fact = FUN_FACTS[Math.floor(Math.random() * FUN_FACTS.length)];
    byId('factTitle').textContent = fact.title;
    byId('factText').textContent = fact.fact;
    playAnimation(byId('facts'), 'appear');
}

// Pulses the hotspots and Pip once, so players see they can be tapped.
function pulseHotspots() {
    const targets = document.querySelectorAll('#scene .hotspot, #factsPip');
    targets.forEach(function (element) {
        element.classList.add('hint');
    });
    setTimeout(function () {
        targets.forEach(function (element) {
            element.classList.remove('hint');
        });
    }, 2400);
}

function anythingBroken() {
    for (const cardId in game.effects.locked) {
        if (game.effects.locked[cardId] > 0) {
            return true;
        }
    }
    return false;
}

function setUpPage() {
    fillStaticIcons();      // the icons written into index.html (js/icons.js)
    // Start screen. The Launch button and the training are set up in intro.js.
    byId('sourcesbutton').addEventListener('click', function () {
        showPopup('sourcesPopup');
    });

    // Sources popup
    fillSources();
    byId('sourcesClose').addEventListener('click', hidePopups);

    // The six cards. Each card gets a counter ("x2") and a minus button.
    for (let i = 0; i < CARD_IDS.length; i++) {
        const cardId = CARD_IDS[i];
        const element = byId(cardId);

        const count = document.createElement('div');
        count.className = 'card-count';
        element.appendChild(count);

        const minus = document.createElement('button');
        minus.className = 'card-minus';
        minus.textContent = '-';
        minus.title = 'Take back one ' + CARDS[cardId].name;
        minus.addEventListener('click', function (event) {
            event.stopPropagation();    // do not also pick the card
            unpickCard(cardId);
        });
        element.appendChild(minus);
        const key = document.createElement('div');
        key.className = 'card-key';
        key.textContent = i + 1;
        element.appendChild(key)

        element.addEventListener('click', function () {
            pickCard(cardId);
        });
    }

    document.addEventListener('keydown', onKeyDown);

    // The plan and the End turn button
    byId('clearPlanButton').addEventListener('click', clearPlan);
    byId('endTurnButton').addEventListener('click', onEndTurnClick);

    // Call Earth
    byId('callEarth').addEventListener('click', function () {
        if (!busy && whyCannotCallEarth() === '' && getPlanPower() >= CONFIG.callEarthCost) {
            const broken = anythingBroken();
            byId('earthTopics').querySelectorAll('.choice').forEach(function (choice) {
                choice.classList.toggle('suggested', broken && choice.dataset.topic === 'repair');
            });
            showPopup('earthPopup');
        }
    });
    byId('earthClose').addEventListener('click', hidePopups);
    for (let i = 0; i < EARTH_TOPICS.length; i++) {
        const topic = EARTH_TOPICS[i];
        const button = document.createElement('button');
        button.className = 'choice';
        button.dataset.topic = topic.id;
        button.textContent = (i + 1) + '. ' + topic.name + ': ' + topic.text;
        button.addEventListener('click', function () {
            callEarth(topic.id);
            trimPlan();
            hidePopups();
            render();
            showToast('[time] Message sent to Earth!');
        });
        byId('earthTopics').appendChild(button);
    }

    // Sol report
    byId('reportClose').addEventListener('click', function () {
        closeSolReport();
        hidePopups();
        render();
        playAnimation(byId('eventBox'), 'appear');
    });

    // End screen
    byId('newMissionButton').addEventListener('click', startNewMission);
    byId('endMenuButton').addEventListener('click', showStartScreen);

    // Menu (pause)
    byId('menubutton').addEventListener('click', function () {
        if (!busy) {
            showPopup('menuPopup');
        }
    });
    byId('menuResume').addEventListener('click', hidePopups);
    // No rules to read: "Train with Pip again" replays the training (startTraining() in intro.js).
    byId('menuTrain').addEventListener('click', function () {
        hidePopups();
        startTraining();
    });
    byId('menuRestart').addEventListener('click', startNewMission);
    byId('menuQuit').addEventListener('click', showStartScreen);

    // Confirm buttons
    byId('endConfirmBack').addEventListener('click', hidePopups);
    byId('endConfirmGo').addEventListener('click', reallyEndTurn);

    // Mission log
    byId('menuLog').addEventListener('click', function () {
        fillMissionLog('missionLogList');
        showPopup('missionLogPopup');
    });
    byId('missionLogClose').addEventListener('click', function () {
        showPopup('menuPopup');
    });
    byId('copyStoryButton').addEventListener('click', copyStory);

    // Load the night picture early, so the first night appears without a gap.
    const nightPicture = new Image();
    nightPicture.src = 'assets/game_night1.png';

    // Fun facts
    byId('randomFactBtn').addEventListener('click', showRandomFact);
    showRandomFact();
    setUpHotspots();
    byId('powerStat').querySelector('.backup-row').addEventListener('click', function () {
        showToast('[backup] The backup battery is used only when the main battery is empty.');
    });
    byId('factsPip').addEventListener('click', pokePip);

    setUpAirdrop();
}

// Base hotspots and Pip
// Positions are percentages of the picture: left, top, width, height.
// To adjust them, run in the console:  byId('scene').classList.add('debug-hotspots')
function solarText() {
    if (isNight()) {
        return '[power] The solar panels sleep at night.';
    }
    let line = '[power] Solar panels make +' + game.stats.solarPerTurn + ' on every day turn.';
    if (game.effects.dustTurns > 0) {
        line += ' Dust cuts it to ' + Math.round(game.stats.solarPerTurn * CONFIG.dustSolarMultiplier) + '.';
    }
    return line;
}

function getResearchGain() {
    let gain = game.stats.researchScience;
    if (game.effects.researchBoost) {
        gain = Math.round(gain * CONFIG.scienceTipMultiplier);
    }
    if (game.effects.shelterTurns > 0) {
        gain = Math.max(1, Math.round(gain * CONFIG.shelterResearchMultiplier));
    }
    return gain;
}

function antennaText() {
    if (game.earth.pending !== null) {
        return '[time] Waiting for an answer from Earth.';
    }
    if (game.earth.forecast !== null) {
        return '[telescope] Earth says: next turn is "' + getEventInfo(game.earth.forecast.eventId).name + '".';
    }
    return '[time] The antenna talks to Earth. Answers take 1 or 2 turns.';
}

const HOTSPOTS = [
    { label: 'Habitat', left: 22, top: 29, width: 28, height: 42, text: function () {
        let line = '[health] Crew health: ' + Math.max(0, game.health) + ' / ' + game.stats.healthMax + '.';
        const walls = Math.round((1 - game.stats.doseMultiplier) * 100);
        if (walls > 0) {
            line += '   [shelter] Walls block ' + walls + '% of radiation.';
        }
        return line;
    } },
    { label: 'Greenhouse', left: 67, top: 19, width: 18, height: 24, text: function () {
        return '[health] Every greenhouse meal heals ' + game.stats.greenhouseHeal + '.';
    } },
    { label: 'Shelter', left: 59, top: 48, width: 17, height: 25, text: function () {
        if (game.effects.shelterTurns > 0) {
            return '[shelter] The crew is safe for ' + turnsText(game.effects.shelterTurns) + '.';
        }
        return '[shelter] The shelter is empty. Play Take shelter before a storm.';
    } },
    { label: 'Solar panels', left: 12.5, top: 17, width: 7.5, height: 67, text: solarText },
    { label: 'Solar panels', left: 77, top: 50, width: 17, height: 30, text: solarText },
    { label: 'Antenna', left: 25, top: 0, width: 8, height: 28, text: antennaText },
    { label: 'Antenna 2', left: 57, top: 17, width: 8, height: 30, text: antennaText },
    { label: 'Research lab', left: 20.5, top: 73, width: 17, height: 27, text: function () {
        return '[science] Research Lab: +' + getResearchGain() + ' stars for every Research card.';
    } }
];

function setUpHotspots() {
    const scene = byId('scene');
    HOTSPOTS.forEach(function (hotspot) {
        const button = document.createElement('button');
        button.className = 'hotspot';
        button.title = hotspot.label;
        button.setAttribute('aria-label', hotspot.label);
        button.style.left = hotspot.left + '%';
        button.style.top = hotspot.top + '%';
        button.style.width = hotspot.width + '%';
        button.style.height = hotspot.height + '%';
        button.addEventListener('click', function () {
            playAnimation(button, 'poked');
            showToast(hotspot.text());
        });
        scene.appendChild(button);
    });
}

const PIP_QUIPS = [
    'Beep boop! That tickles!',
    'Did you check your power?',
    'I am a very brave robot.',
    'Mars dust gets in my gears!',
    'Tip: take shelter BEFORE the storm.',
    'Science! Science! Science!'
];

function pokePip() {
    let line = PIP_QUIPS[Math.floor(Math.random() * PIP_QUIPS.length)];
    if (game !== null && game.event !== null && game.event.id === 'flareWarning') {
        line = 'The Sun flared! Get ready to shelter!';
    }
    playAnimation(byId('factsPip'), 'poked');
    playSound('boing');

    const old = byId('facts').querySelector('.pip-quip');
    if (old !== null) {
        old.remove();
    }
    const quip = document.createElement('div');
    quip.className = 'pip-quip';
    quip.textContent = line;
    byId('facts').appendChild(quip);
    setTimeout(function () {
        quip.remove();
    }, 2200);
}

// Safety preview: what will happen when the turn ends?

// The power the solar panels add at the end of this turn (same maths as endTurn() in game.js).
function getSolarIncome() {
    if (isNight()) {
        return 0;
    }
    let income = game.stats.solarPerTurn;
    if (game.effects.dustTurns > 0) {
        income = income * CONFIG.dustSolarMultiplier;
    }
    if (game.event.id === 'clearSky') {
        income = income * CONFIG.clearSkyMultiplier;
    }
    return Math.round(income);
}

// Walks through the plan in order, like the game will, and returns a list of
// { level: 'danger' | 'warn' | 'good', text }. "danger" lines ask for a confirmation.
function getTurnPreview() {
    const danger = [];
    const warn = [];
    const good = [];
    const stormDose = getStormDose();

    let sheltered = game.effects.shelterTurns > 0;
    let outside = false;
    let health = game.health;
    for (let i = playedFromPlan; i < plan.length; i++) {
        if (plan[i] === 'shelter') {
            sheltered = true;
        } else if (plan[i] === 'explore') {
            sheltered = false;          // going outside ends the shelter
            outside = true;
        } else if (plan[i] === 'greenhouse') {
            health = Math.min(game.stats.healthMax, health + game.stats.greenhouseHeal);
        } else if (plan[i] === 'crank') {
            health -= CONFIG.crankHealthCost;
        }
    }

    // Power: the solar panels come first, then life support is paid.
    const afterTurn = getPlanPower() + getSolarIncome() - CONFIG.lifeSupportCost;
    if (afterTurn < 0) {
        danger.push({ level: 'danger', text: '[warning] Not enough power for life support! The crew would lose ' + CONFIG.lifeSupportDamage + ' health.' });
    } else if (afterTurn < LOW_POWER) {
        warn.push({ level: 'warn', text: '[power] Power will be low: ' + afterTurn + ' left.' });
    }

    // Health
    if (health <= 0) {
        danger.push({ level: 'danger', text: '[health] The hand crank would use up all the crew health!' });
    } else if (health <= LOW_HEALTH) {
        warn.push({ level: 'warn', text: '[health] Health will be low: ' + Math.round(health) + '.' });
    }

    // Radiation
    let gain = (CONFIG.dosePerTurn + stormDose) * game.stats.doseMultiplier;
    if (sheltered) {
        gain = gain * CONFIG.shelterMultiplier;
    }
    let doseAfter = game.dose + gain;
    if (outside) {
        doseAfter += (CONFIG.doseOutside + stormDose) * game.stats.doseMultiplier;
    }
    if (stormDose > 0 && !sheltered) {
        danger.push({ level: 'danger', text: '[radiation] A solar storm is hitting and the crew is not in the shelter!' });
    } else if (stormDose > 0) {
        good.push({ level: 'good', text: '[shelter] The shelter will block most of the storm.' });
    }
    if (doseAfter >= CONFIG.doseLimit) {
        danger.push({ level: 'danger', text: '[radiation] Radiation will pass the safe limit! -' + CONFIG.overLimitDamage + ' health.' });
    } else if (doseAfter >= HIGH_DOSE) {
        warn.push({ level: 'warn', text: '[radiation] Radiation will be high: ' + Math.round(doseAfter) + ' / ' + CONFIG.doseLimit + '.' });
    }

    // A storm arrives next turn
    if (game.event.id === 'flareWarning') {
        if (sheltered) {
            good.push({ level: 'good', text: '[shelter] Ready for the storm: the shelter is on.' });
        } else if (afterTurn < CARDS.shelter.cost) {
            danger.push({ level: 'danger', text: '[warning] A storm arrives next turn and you will not have the power (' + CARDS.shelter.cost + ') to take shelter!' });
        } else {
            warn.push({ level: 'warn', text: '[warning] A storm arrives next turn! Take shelter now or next turn.' });
        }
    }

    const all = danger.concat(warn, good);
    if (all.length === 0) {
        all.push({ level: 'good', text: '[shelter] Looks safe. Power and radiation are fine.' });
    }
    return all;
}

function onEndTurnClick() {
    if (busy || game.phase !== 'choose') {
        return;
    }
    // Ask first when something dangerous is about to happen (not during Pip's training).
    const dangers = getTurnPreview().filter(function (line) {
        return line.level === 'danger';
    });
    const training = typeof intro !== 'undefined' && intro.training;
    if (dangers.length > 0 && !training) {
        fillList('endConfirmList', dangers.map(function (line) {
            return line.text;
        }));
        showPopup('endConfirmPopup');
        byId('endConfirmBack').focus();     // Enter or Space on the popup means "Go back"
        return;
    }
    reallyEndTurn();
}

function reallyEndTurn() {
    if (busy || game.phase !== 'choose') {
        return;
    }
    hidePopups();
    busy = true;
    playedFromPlan = 0;
    playNextCard();
}

let lastUnpickTime = 0;     // when a card was last taken back (a tap right after it is ignored)

// Takes the card at this place out of the plan.
function removeFromPlan(index) {
    if (busy || index < 0 || index >= plan.length) {
        return;
    }
    const before = plan.length;
    plan.splice(index, 1);
    trimPlan();                         // drops cards that can no longer be paid
    lastUnpickTime = Date.now();
    playSound('unpick');
    if (plan.length < before - 1) {
        showToast('[warning] Some cards were dropped: there is not enough power for them now.');
    }
    render();
}

// Swaps a card with the one before it.
function moveChipEarlier(index) {
    if (busy || index <= 0 || index >= plan.length) {
        return;
    }
    const previous = plan.slice();
    const card = plan[index];
    plan[index] = plan[index - 1];
    plan[index - 1] = card;
    if (getPlanPower() < 0) {
        plan = previous;                // that order cannot be paid: put it back
        playAnimation(byId(card), 'refused');
        playSound('nope');
        showToast('[power] Not enough power to play them in that order.');
        return;
    }
    playSound('pick');
    render();
}

// Shake and dimming
let shownEventKey = '';

function shakeScene(strength, duration) {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof shakeElement !== 'function') {
        return;
    }
    shakeElement(byId('scene'), duration, strength, 0);
}

function renderAtmosphere() {
    // A new storm or a new fault shakes the picture once.
    const key = getTurnNumber() + ':' + game.event.id;
    if (key !== shownEventKey) {
        shownEventKey = key;
        if (game.event.id === 'solarStorm') {
            playSound('thrust');
        } else if (game.event.id === 'fault') {
            shakeScene(4, 500); // shake, maybe delete
            playSound('clunk');
        }
    }

    // Broken equipment or empty batteries dim the lights. A failed life support makes them flicker.
    const scene = byId('scene');
    const lifeSupportFailed = game.turnNews.length > 0 && game.turnNews.some(function (line) {
        return line.indexOf('No power') === 0;
    });
    scene.classList.toggle('dim', game.power + game.backup <= 0);
    scene.classList.toggle('blackout', lifeSupportFailed);
}

// Mission log
function getClosestCall() {
    let best = null;
    game.history.forEach(function (entry) {
        if (best === null || entry.minHealth < best.minHealth) {
            best = entry;
        }
    });
    return best;
}

function fillMissionLog(listId) {
    const list = byId(listId);
    list.innerHTML = '';
    if (game.history.length === 0) {
        const empty = document.createElement('li');
        empty.textContent = 'Nothing yet. Finish your first sol to start the story!';
        list.appendChild(empty);
        return;
    }
    game.history.forEach(function (entry) {
        const info = getEventInfo(entry.event);
        const item = document.createElement('li');

        const title = document.createElement('div');
        title.className = 'log-title';
        setIconText(title, '[' + (info !== null ? info.icon : 'calm') + '] Sol ' + entry.sol + ': '
            + (info !== null ? info.name : 'Quiet sol') + (entry.partial ? ' (the crew flew home)' : ''));
        item.appendChild(title);

        let details = '[health] ' + signed(entry.healthChange) + ' (lowest ' + entry.minHealth + ')';
        if (entry.discovery) {
            details += '   [science] Discovery!';
        }
        if (entry.upgrade !== '') {
            details += '   Upgrade: ' + entry.upgrade;
        }
        const detail = document.createElement('div');
        detail.className = 'log-detail';
        setIconText(detail, details);
        item.appendChild(detail);

        list.appendChild(item);
    });
}

// A strip of 10 squares on the end screen: the biggest event of each sol, a star for a discovery.
function fillTimeline() {
    const strip = byId('endTimeline');
    strip.innerHTML = '';
    for (let sol = 1; sol <= CONFIG.sols; sol++) {
        const entry = game.history.find(function (e) {
            return e.sol === sol;
        });
        const cell = document.createElement('div');
        cell.className = 'timeline-cell';
        if (entry === undefined) {
            cell.classList.add('empty');
        } else {
            const info = getEventInfo(entry.event);
            cell.innerHTML = iconHtml(info !== null ? info.icon : 'calm');
            if (entry.discovery) {
                cell.insertAdjacentHTML('beforeend', '<span class="timeline-star">' + iconHtml('science') + '</span>');
            }
            if (entry.minHealth <= LOW_HEALTH) {
                cell.classList.add('close');
            }
            cell.title = 'Sol ' + sol + ': ' + (info !== null ? info.name : 'Quiet sol') + ', lowest health ' + entry.minHealth;
        }
        const number = document.createElement('span');
        number.className = 'timeline-number';
        number.textContent = sol;
        cell.appendChild(number);
        strip.appendChild(cell);
    }
    const close = getClosestCall();
    byId('endCloseCall').textContent = close === null ? '' : 'Closest call: Sol ' + close.sol + ', health fell to ' + close.minHealth + '.';
}

// Copies a short story of the run, to show friends and family.
function copyStory() {
    const close = getClosestCall();
    const lines = [
        'Commander ' + intro.callsign + ":",
        'OneMoreSol: ' + byId('endTitle').textContent,
        'Sol ' + game.sol + ' / ' + CONFIG.sols + ', ' + game.discoveries + ' discoveries.'
    ];
    if (close !== null) {
        lines.push('Closest call: Sol ' + close.sol + ', health fell to ' + close.minHealth + '.');
    }
    lines.push('Can you beat it? https://onemoresol.earth');

    const button = byId('copyStoryButton');
    function show(text) {
        button.textContent = text;
        setTimeout(function () {
            button.textContent = 'Copy my story';
        }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lines.join('\n')).then(function () {
            show('Copied!');
        }).catch(function () {
            show('Could not copy');
        });
    } else {
        show('Could not copy');
    }
}

// Keys during Pip's training. They press the real buttons, so the training's
// click guard (guardClick in intro.js) decides what is allowed.
function onTrainingKey(event) {
    if (event.key === 'Escape') {
        if (byId('earthPopup').classList.contains('active')) {
            hidePopups();
        }
        return;
    }

    // Enter or Space: Pip's Next button, or End turn when there is no Next button
    if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (document.activeElement) {
            document.activeElement.blur();
        }
        const next = byId('coachNext');
        if (next.style.display !== 'none') {
            next.click();
        } else {
            byId('endTurnButton').click();
        }
        return;
    }

    if (busy) {
        return;
    }

    // Call Earth popup: 1-4
    if (byId('earthPopup').classList.contains('active')) {
        if (event.key >= '1' && event.key <= '4') {
            event.preventDefault();
            const button = byId('earthTopics').children[Number(event.key) - 1];
            if (button) {
                button.click();
            }
        }
        return;
    }

    if (event.key >= '1' && event.key <= '6') {
        event.preventDefault();
        byId(CARD_IDS[Number(event.key) - 1]).click();
    } else if (event.key === 'e' || event.key === 'E') {
        byId('callEarth').click();
    }
}

// Keyboard
function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
        return;
    }
    if (!gamescreen.classList.contains('active')) {
        return;
    }
    // if (typeof intro !== 'undefined' && intro.training) {
    //     return; // Pip's training has its own rules
    // }
    if (event.target.closest && event.target.closest('input, textarea, select') !== null) {
        return;
    }
    if (typeof intro !== 'undefined' && intro.training) {
        onTrainingKey(event);
        return;
    }

    // Escape closes the popups the player opened on purpose.
    if (event.key === 'Escape') {
        const closable = ['endConfirmPopup', 'earthPopup', 'missionLogPopup', 'menuPopup'];
        for (let i = 0; i < closable.length; i++) {
            if (byId(closable[i]).classList.contains('active')) {
                hidePopups();
                return;
            }
        }
        return;
    }
    // Sol report: Enter or Space presses Continue
    if (byId('solReportPopup').classList.contains('active') && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        if (document.activeElement) {
            document.activeElement.blur();   // so the focused End turn button cannot fire too
        }
        byId('reportClose').click();
        return;
    }

    // Call Earth: keys 1-4 pick the topic
    if (byId('earthPopup').classList.contains('active') && event.key >= '1' && event.key <= '4') {
        event.preventDefault();
        const button = byId('earthTopics').children[Number(event.key) - 1];
        if (button) {
            button.click();
        }
        return;
    }
    if (document.querySelector('.overlay.active') !== null) {
        return; // the other popups belong to the game phase
    }

    if (event.key >= '1' && event.key <= '6') {
        event.preventDefault();
        pickCard(CARD_IDS[Number(event.key) - 1], true);
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault();
        if (plan.length > 0) {
            removeFromPlan(plan.length - 1);
        }
    } else if (event.key === 'e' || event.key === 'E') {
        byId('callEarth').click();
    } else if (event.key === 'Enter' || event.key === ' ') {
        if (event.target.closest && event.target.closest('button') !== null) {
            return; // a focused button handles Enter and Space itself
        }
        event.preventDefault();
        onEndTurnClick();
    }
}

setUpPage();