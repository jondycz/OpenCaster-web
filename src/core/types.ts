export type Point = [number, number];
export interface Spell {
  name: string; key: string; outline: Point[]; element: string | null; pronunciation: string; subtitle: string;
  description: string; notable_uses: string; type: string; difficulty: string; color: string; colors: string[];
  effects: boolean; sounds: string[]; video: string | null;
}
export interface MediaLibrary {
  wand_awake: string | null; cast_loop: string | null; mastery_video: string | null; duel_intro: string | null;
  mishaps: string[]; houses: Record<string, string>; patronuses: Record<string, string>;
}
export interface WandInfo {
  address: string; name: string; label: string; nickname: string; color: string; own_color: boolean;
  display_mode?: boolean; connected: boolean; ready: boolean; wanted: boolean; battery: number | null;
  npc?: boolean; level?: string | null;
}
export interface Match { spell: string; key: string; score: number; margin: number | null; success: boolean; threshold: number }
export interface Cast {
  trail: Point[]; gate: string; ranked: Match[]; target: string | null; accepted: boolean;
  spell: string | null; message: string; best: string | null;
}
export interface SpellEvent {
  name: string; source: string; count: number; mastered_now: boolean; wand: string; wand_label: string;
  colors: string[]; pronunciation: string; sound: string | null; video: string | null; patronus_video: string | null;
}
export interface LabelAsk { predicted: string | null; accepted: boolean; target: string | null; scores: [string, number][] }
export interface DuelSnap {
  mode: 'race' | 'clash' | 'club'; phase: string; round: number; spell: string | null; count: number; players: string[];
  scores: Record<string, number>; round_winner: string | null; winner: string | null; message: string;
  wins_needed: number; cast_s: number; player_info: WandInfo[]; npc_level: string | null;
  locked?: string[]; picks?: Record<string, string>; elements?: Record<string, string>; line?: string; overtime?: boolean;
  turn?: string | null; turn_kind?: string; turn_no?: number; window_s?: number; incoming?: string | null;
  incoming_element?: string | null; chain?: { player: string; spell: string; [k: string]: unknown }[]; loser?: string | null;
}
export interface EnvState {
  contents: string; fire_color: string; pose: string; broken: boolean; stone: boolean; frost: boolean; soot: number;
  tint: string | null; rune: boolean; vines: boolean; bound: string; stuck: boolean; sealed: boolean; shield: string;
  light: string; music: string; mood: string; held: string; weather: string; history: string[]; present: boolean;
  steering: string | null;
}
export interface EnvEvent {
  state: EnvState; outcome: { spell: string; text: string; fx: string[]; blocked: boolean } | null;
  before: { contents: string; pose: string } | null; wand: string | null;
}
export interface CalState {
  id: string; icon: string; title: string; instruction: string; step: number; steps: number; phase: string;
  progress: number; status: string; status_kind: string; done: boolean;
}
export interface CoreSettings { default_color: string; house: string; patronus: string; passive_mode: boolean }
export interface Hello {
  ble: { service: string; battery: string; prefixes: string[] }; settings: CoreSettings; progress: Record<string, number>;
  library: { spells: Spell[]; media: MediaLibrary }; houses: Record<string, string>; mastery_casts: number;
  elements: { names: Record<string, string>; beats: Record<string, Record<string, string>>; spells: Record<string, string[]> };
  duel: { modes: string[]; pools: string[]; orders: string[]; levels: string[]; npc: string; club_max: number;
    cast_s_range: [number, number]; cast_s: Record<string, number> };
  media_pack: { url: string; size: number } | null; env: EnvState;
}
