/** A made-up film whose 25 shots use every vocabulary word at least once. */
import {words} from '../src/request.mjs';

export function coverage() {
    const pick = (name, i) => words[name][((i % words[name].length) + words[name].length) % words[name].length];
    const colours = ['#C8553D', '#2E6E8A', '#D8A23A', '#4E8A5A', '#7A4E8A', '#3C4A78', '#E07A5A', '#5A8AA8'];
    const cast = words.outfit.map((outfit, i) => ({
        id: `c${i}`, name: `Person ${i}`, role: 'extra', outfit, coat: colours[i % 8], trousers: '#2E3650', accent: colours[(i + 3) % 8], hat: pick('hat', i), hat_color: colours[(i + 5) % 8],
        head: pick('head', i), build: pick('build', i + Math.floor(i / 3)), facial_hair: pick('facial_hair', i), hair: pick('hair', i + 1), hair_color: ['#6A4128', '#2A2028', '#C88A4A'][i % 3], glasses: i % 4 === 1,
    }));
    const object = {id: 'engine', name: 'Test engine', parts: words.material.map((material, i) => ({shape: pick('shape', i), size: [.5, .5, .4], at: [(i % 3 - 1) * .55, .3 + Math.floor(i / 3) * .55, 0], turn: [0, i * 12, 0], color: colours[i % 8], material}))};
    const shots = Array.from({length: 25}, (_, i) => {
        const a = cast[i % 12], b = cast[(i + 5) % 12], pair = i % 3 === 1, big = ['tree', 'house', 'boat', 'car', 'ladder', 'pole', 'lamp'].includes(pick('prop', i));
        return {
            beat: `Test ${i + 1}`, line: `Shot number ${i + 1} shows the ${pick('prop', i)} in the ${pick('set', i)}.`, direction: 'plain', visual: '', set: pick('set', i), time: pick('time', i + Math.floor(i / 4)), light: pick('light', i),
            camera: {framing: pick('framing', i), move: pick('move', i), focus: i % 5 === 4 ? pick('prop', i) : i % 11 === 6 ? 'engine' : a.id},
            actors: [{id: a.id, at: [pair ? -.6 : -.3, 0], facing: i % 2 ? 'right' : 'left', mood: pick('mood', i), action: pick('action', i), held: pick('held', i)},
                ...pair ? [{id: b.id, at: [.7, -.2], facing: 'left', mood: pick('mood', i + 6), action: pick('action', i + 5), held: 'none'}] : []],
            props: [{kind: pick('prop', i), at: [big ? 1.6 : 1.1, big ? -3 : -.4], scale: 1, turn: 10, color: '', motion: pick('motion', i), text: ['sign', 'screen', 'phone', 'door'].includes(pick('prop', i)) ? 'OPEN LATE' : ''},
                ...i % 11 === 6 ? [{kind: 'engine', at: [.9, -.3], scale: 1, turn: 0, color: '', motion: 'shake', text: ''}] : []],
            effect: pick('effect', i), sound: '',
        };
    });
    return {schema: 'film.v1', language: 'en', title: 'Every word', story: 'inside', cast, objects: [object], shots};
}
