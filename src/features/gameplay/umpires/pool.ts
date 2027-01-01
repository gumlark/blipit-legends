import type { Umpire } from "./types";

export type Crew = readonly [Umpire, Umpire, Umpire, Umpire];

/**
 * Every umpire in the game, in their regular crews of four. All names are invented, and all are
 * men's names, because every umpire in 3D is drawn as a man. Their ids never change.
 *
 * Miss rates run from 50 to 90 per 1000 called pitches and average 72, matching the
 * spread of real plate umpires (about 5% to 9%). A game finds its crew by position in
 * this list, so reordering, adding or removing entries changes who works existing seeds.
 */
export const UMPIRE_CREWS: readonly Crew[] = [
  [
    { id: "ump_01", name: "Desmond Quillfeather", missRate: 67, zone: "tight" },
    { id: "ump_02", name: "Mario Tavenner", missRate: 71, zone: "average" },
    { id: "ump_03", name: "Otis Brackwater", missRate: 66, zone: "wide" },
    { id: "ump_04", name: "Leonard Fairwick", missRate: 72, zone: "average" },
  ],
  [
    { id: "ump_05", name: "Horace Dunmoor", missRate: 71, zone: "average" },
    { id: "ump_06", name: "Benedict Solanke", missRate: 84, zone: "wide" },
    { id: "ump_07", name: "Clem Hollowbrook", missRate: 80, zone: "wide" },
    { id: "ump_08", name: "Tobias Wrenfield", missRate: 53, zone: "tight" },
  ],
  [
    { id: "ump_09", name: "Rutger Marchbank", missRate: 73, zone: "wide" },
    { id: "ump_10", name: "Ignacio Belmarez", missRate: 76, zone: "tight" },
    { id: "ump_11", name: "Percy Stonegate", missRate: 82, zone: "average" },
    { id: "ump_12", name: "Will Oxenham", missRate: 50, zone: "tight" },
  ],
  [
    { id: "ump_13", name: "Amos Thistledown", missRate: 90, zone: "tight" },
    { id: "ump_14", name: "Yancy Crestmore", missRate: 80, zone: "wide" },
    { id: "ump_15", name: "Dmitri Valhorn", missRate: 55, zone: "average" },
    { id: "ump_16", name: "Gus Pennywhistle", missRate: 77, zone: "average" },
  ],
  [
    { id: "ump_17", name: "Norman Ashgrove", missRate: 62, zone: "wide" },
    { id: "ump_18", name: "Kofi Adomako-Reed", missRate: 87, zone: "average" },
    { id: "ump_19", name: "Linus Garrowby", missRate: 73, zone: "tight" },
    { id: "ump_20", name: "Esteban Montclova", missRate: 76, zone: "average" },
  ],
  [
    { id: "ump_21", name: "Rufus Tallendine", missRate: 74, zone: "average" },
    { id: "ump_22", name: "Haruto Kirisawa", missRate: 60, zone: "wide" },
    { id: "ump_23", name: "Barnaby Coldwell-Pike", missRate: 78, zone: "tight" },
    { id: "ump_24", name: "Didier Rousselay", missRate: 83, zone: "average" },
  ],
  [
    { id: "ump_25", name: "Mack Underbridge", missRate: 59, zone: "wide" },
    { id: "ump_26", name: "Pranav Chandrakar", missRate: 70, zone: "average" },
    { id: "ump_27", name: "Silas Winterbourne", missRate: 74, zone: "tight" },
    { id: "ump_28", name: "Roland Ketterwell", missRate: 68, zone: "average" },
  ],
  [
    { id: "ump_29", name: "Teodoro Casavilla", missRate: 75, zone: "average" },
    { id: "ump_30", name: "Angus Wetherlam", missRate: 63, zone: "wide" },
    { id: "ump_31", name: "Jubal Hawksmoor", missRate: 81, zone: "average" },
    { id: "ump_32", name: "Cornelius Lathbury", missRate: 79, zone: "tight" },
  ],
  [
    { id: "ump_33", name: "Emeka Okonwara", missRate: 88, zone: "wide" },
    { id: "ump_34", name: "Floyd Bramblecote", missRate: 65, zone: "wide" },
    { id: "ump_35", name: "Sverre Halvard", missRate: 64, zone: "average" },
    { id: "ump_36", name: "Leopold Drizzleton", missRate: 73, zone: "tight" },
  ],
  [
    { id: "ump_37", name: "Vernon Appleyard-Moss", missRate: 85, zone: "tight" },
    { id: "ump_38", name: "Cuauhtemoc Montejano", missRate: 70, zone: "wide" },
    { id: "ump_39", name: "Enoch Farthingale", missRate: 57, zone: "average" },
    { id: "ump_40", name: "Malachy Collingbrook", missRate: 69, zone: "tight" },
  ],
];
