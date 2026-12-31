import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_MPK_MAPPING,
  type MidiMappingConfig,
  type ParsedMidiMessage,
  ccToNormalized,
  decodeRelativeCCDelta,
  deserializeMidiMapping,
  findParamForCC,
  isAkaiMpkDevice,
  parseMidiMessage,
  resolvePadNoteMatch,
  serializeMidiMapping,
} from '../audio/midiMapping';
import type { SynthParams } from '../audio/soundProfiles';

export type MidiAccessState =
  | 'idle'
  | 'connected'
  | 'denied'
  | 'blocked-iframe'
  | 'unsupported';

export interface MidiDeviceSummary {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
  connection: string;
  isAkaiMpk: boolean;
}

export interface MidiLogEntry {
  id: number;
  time: string;
  device: string;
  summary: string;
  raw: string;
}

interface UseWebMidiOptions {
  onNoteOn: (note: number, velocity: number) => void;
  onNoteOff: (note: number) => void;
  onPadTrigger: (padIndex: number, velocity: number) => void;
  onParamCC: (param: keyof SynthParams, value01: number) => void;
  onParamDelta: (param: keyof SynthParams, delta: number) => void;
  onModCC: (value01: number) => void;
  onPitchBend: (value: number) => void;
  onAnyActivity?: (summary: string) => void;
}

const STORAGE_KEY = 'ferroline_midi_map_v1';

export function useWebMidi(options: UseWebMidiOptions) {
  const [supported, setSupported] = useState(false);
  const [accessState, setAccessState] = useState<MidiAccessState>('idle');
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [inIframe, setInIframe] = useState(false);
  const [devices, setDevices] = useState<MidiDeviceSummary[]>([]);
  const [lastActivity, setLastActivity] = useState<string>('');
  const [mapping, setMapping] = useState<MidiMappingConfig>(() => {
    try {
      return deserializeMidiMapping(localStorage.getItem(STORAGE_KEY));
    } catch {
      return structuredClone(DEFAULT_MPK_MAPPING);
    }
  });
  const [learningParam, setLearningParam] = useState<keyof SynthParams | null>(null);
  const [learningPad, setLearningPad] = useState<number | null>(null);
  const [midiLog, setMidiLog] = useState<MidiLogEntry[]>([]);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const mappingRef = useRef(mapping);
  mappingRef.current = mapping;

  const learningParamRef = useRef(learningParam);
  learningParamRef.current = learningParam;

  const learningPadRef = useRef(learningPad);
  learningPadRef.current = learningPad;

  const logIdRef = useRef(1);
  const accessRef = useRef<MIDIAccess | null>(null);

  const persistMapping = useCallback((next: MidiMappingConfig) => {
    setMapping(next);
    try {
      localStorage.setItem(STORAGE_KEY, serializeMidiMapping(next));
    } catch {
      // storage full or restricted
    }
  }, []);

  const resetMapping = useCallback(() => {
    persistMapping(structuredClone(DEFAULT_MPK_MAPPING));
  }, [persistMapping]);

  const setKnobMode = useCallback(
    (knobMode: 'absolute' | 'relative') => {
      persistMapping({ ...mappingRef.current, knobMode });
    },
    [persistMapping]
  );

  const appendLog = useCallback((deviceName: string, parsed: ParsedMidiMessage, rawBytes: Uint8Array | null) => {
    const raw = rawBytes ? Array.from(rawBytes).map((b) => b.toString(16).padStart(2, '0')).join(' ') : '';
    let summary = 'MIDI message';
    if (parsed.type === 'noteOn') summary = `Ch ${parsed.channel} · Note ${parsed.note} vel ${parsed.velocity}`;
    else if (parsed.type === 'noteOff') summary = `Ch ${parsed.channel} · Note Off ${parsed.note}`;
    else if (parsed.type === 'cc') summary = `Ch ${parsed.channel} · CC ${parsed.controller} → ${parsed.value}`;
    else if (parsed.type === 'pitchBend') summary = `Ch ${parsed.channel} · Pitch ${parsed.value >= 0 ? '+' : ''}${parsed.value.toFixed(2)}`;
    else if (parsed.type === 'other') summary = `Ch ${parsed.channel} · 0x${parsed.status.toString(16)}`;

    setLastActivity(summary);
    optionsRef.current.onAnyActivity?.(summary);

    const entry: MidiLogEntry = {
      id: logIdRef.current++,
      time: new Date().toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' }),
      device: deviceName,
      summary,
      raw,
    };
    setMidiLog((prev) => [entry, ...prev].slice(0, 24));
  }, []);

  const handleMidiMessage = useCallback(
    (deviceName: string, data: Uint8Array | null) => {
      if (!data) return;
      const parsed = parseMidiMessage(data);
      // Skip continuous clock / active-sensing ticks so real events stay readable
      if (parsed.type === 'realtime') return;

      appendLog(deviceName, parsed, data);

      if (parsed.type === 'cc') {
        if (learningParamRef.current) {
          const target = learningParamRef.current;
          const next = {
            ...mappingRef.current,
            knobCC: { ...mappingRef.current.knobCC, [target]: parsed.controller },
          };
          persistMapping(next);
          setLearningParam(null);
          return;
        }
        if (parsed.controller === mappingRef.current.modCC) {
          optionsRef.current.onModCC(ccToNormalized(parsed.value));
          return;
        }
        const matchedParam = findParamForCC(mappingRef.current, parsed.controller);
        if (matchedParam) {
          if (mappingRef.current.knobMode === 'relative') {
            const delta = decodeRelativeCCDelta(parsed.value);
            if (delta !== 0) {
              optionsRef.current.onParamDelta(matchedParam, delta * 0.25);
            }
          } else {
            optionsRef.current.onParamCC(matchedParam, ccToNormalized(parsed.value));
          }
        }
        return;
      }

      if (parsed.type === 'noteOn') {
        if (learningPadRef.current !== null) {
          const padIdx = learningPadRef.current;
          const nextPadNotes = { ...mappingRef.current.padNotes };
          for (const [noteKey, idx] of Object.entries(nextPadNotes)) {
            if (idx === padIdx) delete nextPadNotes[Number(noteKey)];
          }
          nextPadNotes[parsed.note] = padIdx;
          persistMapping({ ...mappingRef.current, padNotes: nextPadNotes });
          setLearningPad(null);
          return;
        }

        const mappedPad = resolvePadNoteMatch(mappingRef.current, parsed.note, parsed.channel);
        if (mappedPad !== null) {
          optionsRef.current.onPadTrigger(mappedPad, parsed.velocity);
          return;
        }
        optionsRef.current.onNoteOn(parsed.note, parsed.velocity);
        return;
      }

      if (parsed.type === 'noteOff') {
        if (resolvePadNoteMatch(mappingRef.current, parsed.note, parsed.channel) === null) {
          optionsRef.current.onNoteOff(parsed.note);
        }
        return;
      }

      if (parsed.type === 'pitchBend') {
        optionsRef.current.onPitchBend(parsed.value);
      }
    },
    [appendLog, persistMapping]
  );

  const attachInputs = useCallback(
    (midiAccess: MIDIAccess) => {
      const summaries: MidiDeviceSummary[] = [];
      midiAccess.inputs.forEach((input) => {
        const name = input.name || 'USB MIDI Input';
        // Explicitly open port so hot-plugged hardware never stalls in "closed" state
        if (input.connection !== 'open' && typeof input.open === 'function') {
          void input.open().catch(() => {
            // browser will update connection via onstatechange
          });
        }
        summaries.push({
          id: input.id,
          name,
          manufacturer: input.manufacturer || 'Unknown',
          state: input.state || 'connected',
          connection: input.connection || 'open',
          isAkaiMpk: isAkaiMpkDevice(name),
        });
        input.onmidimessage = (event) => handleMidiMessage(name, event.data);
      });
      setDevices(summaries);
    },
    [handleMidiMessage]
  );

  const connectMidi = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      setAccessState('unsupported');
      setErrorDetail('This browser does not expose Web MIDI. Open this app in Chrome or Edge.');
      return;
    }

    setErrorDetail('');
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      accessRef.current = access;
      setSupported(true);
      setAccessState('connected');
      attachInputs(access);
      access.onstatechange = () => {
        attachInputs(access);
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : 'Error';
      const msg = err instanceof Error ? err.message : String(err);
      const isPolicyBlocked =
        /permissions policy|feature.*midi|disallowed|security/i.test(`${name} ${msg}`);
      const embedded = typeof window !== 'undefined' && window.self !== window.top;

      if (isPolicyBlocked && embedded) {
        setAccessState('blocked-iframe');
        setErrorDetail(
          'Embedded preview frames block USB MIDI access. Open the app URL directly in a new Chrome or Edge tab.'
        );
      } else {
        setAccessState('denied');
        setErrorDetail(msg || `${name}: Browser denied MIDI access.`);
      }
    }
  }, [attachInputs]);

  useEffect(() => {
    const embedded = typeof window !== 'undefined' && window.self !== window.top;
    setInIframe(embedded);

    const canMidi = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
    setSupported(canMidi);
    if (!canMidi) {
      setAccessState('unsupported');
      setErrorDetail('This browser does not expose Web MIDI. Use Chrome or Edge.');
      return;
    }

    // Attempt silent auto-connect when permission is already granted
    navigator.permissions
      ?.query({ name: 'midi' as PermissionName })
      .then((res) => {
        if (res.state === 'granted') {
          void connectMidi();
        }
      })
      .catch(() => {
        // Ignore; user can trigger Connect MIDI directly
      });

    return () => {
      if (accessRef.current) {
        accessRef.current.inputs.forEach((inp) => {
          inp.onmidimessage = null;
        });
      }
    };
  }, [connectMidi]);

  return {
    supported,
    accessState,
    errorDetail,
    inIframe,
    devices,
    lastActivity,
    mapping,
    learningParam,
    setLearningParam,
    learningPad,
    setLearningPad,
    midiLog,
    connectMidi,
    setKnobMode,
    resetMapping,
    clearLog: () => setMidiLog([]),
  };
}
