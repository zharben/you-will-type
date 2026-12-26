import type { Direction, GameModeValue } from './types';

// Exact tile & grid geometry from engine.cfg, game.tscn, and entity.tscn
export const SHIFT_X = 10;
export const SHIFT_Y = 13;
export const TILE_W = 20;
export const TILE_H = 22;
export const UNIT_W = 16;
export const UNIT_H = 16;

// Clear color from engine.cfg: #ff306082
export const CLEAR_COLOR = '#306082';

// Exact scoring constants from game.tscn
export const POINTS_PERFECT = 1000;
export const POINTS_DIRTY = 100;
export const POINTS_ROAD = 10;
export const POINTS_SHROOM = 100;
export const POINTS_FAIL = -250;
export const POINTS_NO_FAIL_RATIO = 4;
export const POINTS_HI = 10;

// Exact character pools from game.tscn
export const LETTERS: readonly string[] = [
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i',
  'j', 'k', 'l', 'm', 'n', 'o', 'p', 'r',
  's', 't', 'u', 'w', 'v', 'x', 'y', 'z',
];

export const NUMBERS: readonly string[] = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
];

export const MIXED_SAFE: readonly string[] = [
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h',
  'j', 'k', 'l', 'm', 'n', 'p', 'r',
  's', 't', 'u', 'w', 'v', 'x', 'y',
  '3', '4', '5', '6', '7', '8', '9',
];

// Word bank (curated; punctuation, proper nouns, and profanity excluded)
export const WORDS_BANK: readonly string[] = [
  'the', 'to', 'and', 'of', 'a', 'in', 'is', 'I', 'you', 'it',
  'for', 'that', 'on', 'was', 'with', 'are', 'this', 'be', 'not', 'as',
  'at', 'he', 'have', 'from', 'or', 'they', 'all', 'but', 'by', 'your',
  'one', 'can', 'we', 'his', 'if', 'will', 'what', 'about', 'my', 'do',
  'there', 'an', 'up', 'had', 'out', 'when', 'so', 'no', 'would', 'more',
  'she', 'were', 'her', 'like', 'me', 'some', 'their', 'other', 'time', 'has',
  'get', 'them', 'then', 'people', 'how', 'see', 'who', 'just', 'new', 'into',
  'now', 'been', 'which', 'only', 'could', 'know', 'any', 'these', 'over', 'than',
  'back', 'him', 'first', 'very', 'us', 'go', 'our', 'good', 'may', 'make',
  'here', 'two', 'many', 'also', 'way', 'did', 'where', 'use', 'down', 'home',
  'well', 'after', 'day', 'think', 'help', 'find', 'most', 'work', 'its', 'made',
  'too', 'little', 'want', 'right', 'because', 'much', 'even', 'each', 'should', 'through',
  'before', 'long', 'take', 'look', 'must', 'off', 'am', 'around', 'why', 'come',
  'old', 'last', 'still', 'need', 'same', 'man', 'such', 'got', 'big', 'next',
  'something', 'another', 'name', 'water', 'say', 'world', 'never', 'great', 'again', 'those',
  'place', 'read', 'put', 'school', 'house', 'part', 'under', 'while', 'found', 'own',
  'every', 'away', 'small', 'year', 'tell', 'life', 'three', 'best', 'really', 'set',
  'high', 'might', 'went', 'both', 'thought', 'came', 'without', 'few', 'better', 'always',
  'let', 'book', 'give', 'end', 'between', 'left', 'show', 'thing', 'sure', 'top',
  'hard', 'keep', 'money', 'free', 'once', 'white', 'live', 'room', 'information', 'yes',
  'page', 'since', 'group', 'please', 'number', 'city', 'men', 'children', 'head', 'black',
  'until', 'night', 'large', 'call', 'play', 'enough', 'run', 'today', 'ever', 'line',
  'food', 'hand', 'open', 'try', 'air', 'family', 'car', 'real', 'side', 'far',
  'against', 'lot', 'course', 'person', 'took', 'change', 'anything', 'light', 'state', 'saw',
  'red', 'told', 'feel', 'however', 'important', 'system', 'someone', 'mother', 'during', 'full',
  'along', 'game', 'job', 'together', 'nothing', 'seen', 'list', 'kind', 'body', 'care',
  'though', 'special', 'box', 'order', 'soon', 'word', 'buy', 'sun', 'done', 'second',
  'yet', 'country', 'often', 'start', 'young', 'story', 'oh', 'business', 'above', 'heard',
  'able', 'almost', 'land', 'sound', 'face', 'four', 'front', 'point', 'mean', 'ask',
  'else', 'stop', 'learn', 'street', 'ago', 'write', 'problem', 'bad', 'everything', 'maybe',
  'father', 'friend', 'door', 'talk', 'several', 'send', 'wrote', 'later', 'near', 'remember',
  'news', 'green', 'anyone', 'love', 'dog', 'move', 'mind', 'table', 'across', 'case',
  'form', 'already', 'whole', 'paper', 'believe', 'power', 'class', 'boy', 'idea', 'north',
  'inside', 'hot', 'everyone', 'close', 'either', 'turn', 'area', 'picture', 'store', 'less',
  'blue', 'hear', 'knew', 'fast', 'probably', 'become', 'example', 'women', 'least', 'fire',
  'earth', 'below', 'fact', 'voice', 'began', 'road', 'music', 'question', 'week', 'early',
  'south', 'behind', 'center', 'usually', 'given', 'space', 'pay', 'morning', 'matter', 'window',
  'five', 'size', 'short', 'low', 'cut', 'past', 'bill', 'general', 'girl', 'government',
  'answer', 'easy', 'quite', 'woman', 'half', 'fun', 'dark', 'upon', 'outside', 'fine',
  'feet', 'lost', 'himself', 'ground', 'office', 'stay', 'within', 'field', 'company', 'sat',
  'held', 'leave', 'king', 'watch', 'felt', 'message', 'human', 'happy', 'understand', 'bit',
  'rest', 'check', 'possible', 'town', 'mark', 'energy', 'main', 'taken', 'eat', 'tree',
  'gave', 'known', 'team', 'shall', 'control', 'west', 'nice', 'subject', 'law', 'drive',
  'hold', 'bed', 'party', 'post', 'instead', 'fish', 'strong', 'wrong', 'ready', 'child',
  'sign', 'sent', 'hope', 'wish', 'note', 'sea', 'cold', 'gold', 'search', 'certain',
  'service', 'rather', 'pretty', 'true', 'perhaps', 'wall', 'finally', 'rock', 'type', 'phone',
  'reason', 'study', 'test', 'mail', 'clear', 'baby', 'gone', 'price', 'whether', 'hair',
  'return', 'board', 'age', 'plan', 'river', 'late', 'public', 'longer', 'map', 'bring',
  'support', 'add', 'ball', 'view', 'six', 'among', 'color', 'history', 'wait', 'seem',
  'travel', 'level', 'fall', 'floor', 'report', 'going', 'yeah', 'okay', 'hey', 'ok',
  'gonna', 'sorry', 'uh', 'said', 'doing', 'thank', 'god', 'things', 'does', 'guy',
  'listen', 'wanted', 'guys', 'huh', 'happened', 'thanks', 'trying', 'talking', 'being', 'guess',
  'hi', 'mom', 'getting', 'dad', 'actually', 'yourself', 'coming', 'looking', 'hello', 'years',
  'tonight', 'son', 'um', 'hmm', 'sir', 'saying', 'minute', 'thinking', 'honey', 'myself',
  'exactly', 'having', 'ah', 'happen', 'hurt', 'dead', 'gotta', 'alone', 'excuse', 'kill',
  'whatever', 'wants', 'wanna', 'deal', 'called', 'supposed', 'friends', 'stuff', 'used', 'worry',
  'truth', 'forget', 'cause', 'knows', 'telling', 'wife', 'chance', 'bye', 'somebody', 'heart',
  'miss', 'married', 'making', 'meet', 'anyway', 'looks', 'tomorrow', 'kids', 'trust', 'anymore',
  'ha', 'working', 'makes', 'taking', 'means', 'brother', 'hate', 'says', 'beautiful', 'crazy',
  'sit', 'afraid', 'kid', 'glad', 'days', 'sister', 'minutes', 'everybody', 'couple', 'whoa',
  'feeling', 'daughter', 'wow', 'gets', 'asked', 'break', 'promise', 'doctor', 'tried', 'walk',
  'needs', 'trouble', 'mine', 'times', 'different', 'killed', 'hospital', 'anybody', 'alright', 'wedding',
  'shut', 'die', 'perfect', 'police', 'stand', 'comes', 'hit', 'ya', 'mm', 'waiting',
  'dinner', 'funny', 'husband', 'stupid', 'cool', 'eyes', 'yours', 'moment', 'sleep', 'started',
  'sounds', 'lucky', 'pick', 'sometimes', 'date', 'hours', 'lose', 'hands', 'serious', 'ahead',
  'wonderful', 'fight', 'sick', 'nobody', 'goes', 'death', 'save', 'seems', 'lives', 'worried',
  'upset', 'met', 'brought', 'sort', 'safe', 'living', 'leaving', 'shot', 'loved', 'asking',
  'running', 'figure', 'parents', 'drink', 'absolutely', 'daddy', 'sweet', 'alive', 'sense', 'meant',
  'happens', 'bet', 'blood', 'kidding', 'lie', 'meeting', 'dear', 'coffee', 'seeing', 'fault',
  'ten', 'welcome', 'months', 'hour', 'speak', 'lady', 'thinks', 'hang', 'worse', 'mistake',
  'ooh', 'handle', 'spend', 'totally', 'giving', 'marriage', 'realize', 'president', 'unless', 'girls',
  'needed', 'died', 'scared', 'talked', 'hundred', 'changed', 'completely', 'explain', 'playing', 'certainly',
  'boys', 'relationship', 'loves', 'lying', 'choice', 'anywhere', 'secret', 'future', 'weird', 'luck',
  'turned', 'touch', 'kiss', 'questions', 'obviously', 'wonder', 'pain', 'calling', 'somewhere', 'throw',
  'straight', 'words', 'none', 'feelings', 'worked', 'marry', 'drop', 'cannot', 'dream', 'protect',
  'twenty', 'surprise', 'sweetheart', 'forever', 'poor', 'looked', 'mad', 'except', 'gun', 'dance',
  'takes', 'appreciate', 'especially', 'situation', 'besides', 'weeks', 'pull', 'act', 'worth', 'amazing',
  'expect', 'involved', 'swear', 'piece', 'busy', 'decided', 'happening', 'movie', 'catch', 'step',
  'watching', 'kept', 'darling', 'win', 'honor', 'personal', 'moving', 'till', 'admit', 'problems',
  'murder', 'evil', 'definitely', 'feels', 'honest', 'eye', 'broke', 'missed', 'dollars', 'tired',
  'evening', 'starting', 'entire', 'trip', 'club', 'suppose', 'calm', 'imagine', 'fair', 'caught',
  'blame', 'sitting', 'favor', 'apartment', 'court', 'terrible', 'clean', 'works', 'relax', 'million',
  'charity', 'accident', 'wake', 'prove', 'smart', 'missing', 'forgot', 'interested', 'mouth', 'pregnant',
  'middle', 'ring', 'careful', 'dude', 'ride', 'figured', 'wear', 'shoot', 'stick', 'follow',
  'angry', 'buddy', 'stopped', 'ran', 'war', 'standing', 'forgive', 'jail', 'wearing', 'ladies',
  'kinda', 'lunch', 'eight', 'gotten', 'hoping', 'thousand', 'ridge', 'tough', 'tape', 'count',
  'college', 'boyfriend', 'proud', 'agree', 'birthday', 'seven', 'share', 'offer', 'hurry', 'ow',
  'wondering', 'simple', 'decision', 'building', 'ones', 'finish', 'herself', 'mess', 'deserve', 'evidence',
  'cute', 'dress', 'interesting', 'hotel', 'enjoy', 'quiet', 'concerned', 'staying', 'beat', 'sweetie',
  'mention', 'clothes', 'finished', 'fell', 'neither', 'mmm', 'fix', 'respect', 'spent', 'prison',
  'attention', 'holding', 'calls', 'surprised', 'bar', 'pass', 'keeping', 'gift', 'putting', 'self',
  'owe', 'using', 'ice', 'helping', 'normal', 'aunt', 'lawyer', 'apart', 'plans', 'girlfriend',
  'present', 'private', 'cover', 'judge', 'upstairs', 'sake', 'mommy', 'possibly', 'worst',
];

// Tile IDs from game.tscn & terrain-tileset.tres
export const TILE_SHROOM = 28;
export const TILE_SNAKE = 29;
export const TILE_GRASS = 5;
export const TILE_TRIGGER: readonly number[] = [21, 22, 23];
export const TILE_TRIGGER_EMPTY = 20;
export const TILE_BARRIER = 33;
export const TILE_GATE_LOCKED = 34;
export const TILE_GATE_OPEN = 35;
export const TILE_ROAD_AUTO = 36;

export const ROAD_TILE_IDS: ReadonlySet<number> = new Set([
  8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, TILE_ROAD_AUTO,
]);

// Exact blocked terrain tile IDs from game.tscn + fortified barriers
export const CANT_MOVE: ReadonlySet<number> = new Set([-1, 0, 1, 2, 6, 7, TILE_BARRIER]);

// Initial HP & War Room settings from game.tscn Globals
export const INITIAL_PLAYER_HP = 3;
export const INITIAL_SNAKE_HP = 3;
export const SNAKE_WORDS_COUNT = 3;

// Forest Run mini-game settings
export const FOREST_SHROOM_TRIGGER = 5;
export const FOREST_TARGET_JUMPS = 10;
export const FOREST_INITIAL_HP = 3;
export const PLAYER_COLOR_FILTERS: readonly string[] = [
  'none',
  'hue-rotate(135deg) saturate(1.55) brightness(1.08)', // Emerald / Aqua
  'hue-rotate(205deg) saturate(1.85) brightness(1.12)', // Golden Flame
  'hue-rotate(290deg) saturate(1.7) brightness(1.08)',  // Royal Violet
];

// Movement animation duration (entity.tscn length=1.5 at playback/speed=4.0 => 0.375s;
// the hop lands at t=1.0/4.0 = 0.25s and fades slightly until 0.375s; we make it crisp ~0.26s)
export const MOVE_ANIM_DURATION_SEC = 0.26;
export const DIE_ANIM_DURATION_SEC = 0.5;

// Direction metadata matching spawn_letters in game.tscn
export const DIRECTION_OFFSETS: ReadonlyArray<{
  direction: Direction;
  offsetX: number;
  offsetY: number;
  frame: number;
  flipH: boolean;
}> = [
  { direction: 'a', offsetX: -2 * SHIFT_X, offsetY: 0, frame: 8, flipH: true },
  { direction: 'd', offsetX: 2 * SHIFT_X, offsetY: 0, frame: 8, flipH: false },
  { direction: 'q', offsetX: -SHIFT_X, offsetY: -SHIFT_Y, frame: 7, flipH: true },
  { direction: 'e', offsetX: SHIFT_X, offsetY: -SHIFT_Y, frame: 7, flipH: false },
  { direction: 'z', offsetX: -SHIFT_X, offsetY: SHIFT_Y, frame: 6, flipH: true },
  { direction: 'c', offsetX: SHIFT_X, offsetY: SHIFT_Y, frame: 6, flipH: false },
];

export const MODE_LABELS: Record<GameModeValue, string> = {
  0: 'LETTERS',
  1: 'NUMBERS',
  2: 'HARDCORE',
};

export interface TileRegion {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Exact Rect2 atlas mapping from terrain-tileset.tres (sprites/hexes.png 200x220)
export const TILESET_REGIONS: Readonly<Record<number, TileRegion>> = {
  0: { name: 'water', x: 0, y: 0, w: 20, h: 22 },
  1: { name: 'water2', x: 0, y: 22, w: 20, h: 22 },
  2: { name: 'mountains', x: 0, y: 44, w: 20, h: 22 },
  3: { name: 'ground', x: 20, y: 22, w: 20, h: 22 },
  4: { name: 'dunes', x: 20, y: 44, w: 20, h: 22 },
  5: { name: 'grass', x: 40, y: 66, w: 20, h: 22 },
  6: { name: 'forest', x: 0, y: 66, w: 20, h: 22 },
  7: { name: 'forest2', x: 40, y: 44, w: 20, h: 22 },
  8: { name: 'road', x: 60, y: 0, w: 20, h: 22 },
  9: { name: 'road1', x: 60, y: 22, w: 20, h: 22 },
  10: { name: 'road2', x: 60, y: 44, w: 20, h: 22 },
  11: { name: 'road3', x: 60, y: 66, w: 20, h: 22 },
  12: { name: 'road4', x: 60, y: 88, w: 20, h: 22 },
  13: { name: 'road5', x: 80, y: 0, w: 20, h: 22 },
  14: { name: 'road6', x: 80, y: 22, w: 20, h: 22 },
  15: { name: 'road7', x: 80, y: 44, w: 20, h: 22 },
  16: { name: 'road9', x: 80, y: 66, w: 20, h: 22 },
  17: { name: 'road10', x: 80, y: 88, w: 20, h: 22 },
  18: { name: 'road8', x: 100, y: 0, w: 20, h: 22 },
  19: { name: 'target3', x: 120, y: 0, w: 20, h: 22 },
  20: { name: 'target7', x: 140, y: 22, w: 20, h: 22 },
  21: { name: 'target4', x: 140, y: 0, w: 20, h: 22 },
  22: { name: 'target5', x: 160, y: 0, w: 20, h: 22 },
  23: { name: 'target6', x: 180, y: 0, w: 20, h: 22 },
  24: { name: 'target1', x: 100, y: 22, w: 20, h: 22 },
  25: { name: 'target2', x: 100, y: 44, w: 20, h: 22 },
  26: { name: 'target8', x: 100, y: 66, w: 20, h: 22 },
  27: { name: 'target9', x: 100, y: 88, w: 20, h: 22 },
  28: { name: 'shroom', x: 0, y: 88, w: 20, h: 22 },
  29: { name: 'snake', x: 20, y: 88, w: 20, h: 22 },
  30: { name: 'forest3', x: 40, y: 88, w: 20, h: 22 },
  31: { name: 'forest4', x: 20, y: 66, w: 20, h: 22 },
  32: { name: 'forest5', x: 40, y: 110, w: 20, h: 22 },
  36: { name: 'road_auto', x: 20, y: 22, w: 20, h: 22 },
};

// Default seeded high scores from menu.tscn
export const DEFAULT_HIGH_SCORES = [
  { nick: 'P1X', score: 9000 },
  { nick: 'P1X', score: 8000 },
  { nick: 'P1X', score: 7000 },
  { nick: 'P1X', score: 6000 },
  { nick: 'P1X', score: 5000 },
  { nick: 'P1X', score: 4000 },
  { nick: 'P1X', score: 3000 },
  { nick: 'P1X', score: 2000 },
  { nick: 'P1X', score: 1000 },
] as const;
