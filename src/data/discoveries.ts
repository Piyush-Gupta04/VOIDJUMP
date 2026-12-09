export type DiscoveryCategory = 'IMPORTANT FACT' | 'SCARY FACT' | 'KNOWLEDGE';

export interface CosmicDiscovery {
  id: string;
  distanceLy: number;
  category: DiscoveryCategory;
  title: string;
  fact: string;
}

export const DISCOVERY_TIMELINE: CosmicDiscovery[] = [
  {
    id: 'disc-0',
    distanceLy: 0,
    category: 'IMPORTANT FACT',
    title: 'Earth’s Thin Shield',
    fact: 'Everything you know lives beneath an atmosphere thinner relative to Earth than the skin on an apple. Above 100 km (the Kármán line), unpressurized blood boils at body temperature.',
  },
  {
    id: 'disc-100',
    distanceLy: 100,
    category: 'KNOWLEDGE',
    title: 'Proxima Centauri’s Flare Storms',
    fact: 'Our closest neighboring star system (4.24 ly in real space) is a volatile red dwarf that blasts superflares fierce enough to strip atmospheres off nearby planets.',
  },
  {
    id: 'disc-250',
    distanceLy: 250,
    category: 'SCARY FACT',
    title: 'Spacewalk Silence & Suit Leaks',
    fact: 'In a vacuum, sound cannot travel at all. If your helmet cracks, you feel your saliva fizz into vapor on your tongue before losing consciousness in ~15 seconds.',
  },
  {
    id: 'disc-450',
    distanceLy: 450,
    category: 'IMPORTANT FACT',
    title: 'The Pleiades Blue Fire',
    fact: 'The Seven Sisters star cluster (~444 ly) races through an unrelated cloud of interstellar dust, scattering starlight into ghostly blue filaments.',
  },
  {
    id: 'disc-650',
    distanceLy: 650,
    category: 'SCARY FACT',
    title: 'Betelgeuse on a Hair Trigger',
    fact: 'The red supergiant Betelgeuse (~550–650 ly) is swollen so large that if placed at our Sun’s spot, it would engulf Mars—and it could go supernova anytime in the next 100,000 years.',
  },
  {
    id: 'disc-900',
    distanceLy: 900,
    category: 'KNOWLEDGE',
    title: 'Rogue Worlds Without a Sun',
    fact: 'Billions of sunless rogue planets drift through dark interstellar voids in eternal midnight, warmed only by radioactive decay deep inside their cores.',
  },
  {
    id: 'disc-1200',
    distanceLy: 1200,
    category: 'SCARY FACT',
    title: 'The Coldest Natural Spot Known',
    fact: 'Inside the Boomerang Nebula, rapidly expanding gas from a dying star cools to just 1 Kelvin (-272.15 °C)—colder than the Cosmic Microwave Background itself.',
  },
  {
    id: 'disc-1500',
    distanceLy: 1500,
    category: 'IMPORTANT FACT',
    title: 'Orion’s Stellar Crucible',
    fact: 'At ~1,344 ly, the Orion Nebula is actively forging thousands of baby stars and protoplanetary disks visible to the naked eye as a faint smudge.',
  },
  {
    id: 'disc-1800',
    distanceLy: 1800,
    category: 'SCARY FACT',
    title: 'Earth’s Closest Known Black Hole',
    fact: 'Gaia BH1 sits roughly 1,560 ly away in Ophiuchus—a dormant ~10-solar-mass black hole completely invisible until astronomers noticed a Sun-like star orbiting nothing.',
  },
  {
    id: 'disc-2100',
    distanceLy: 2100,
    category: 'KNOWLEDGE',
    title: 'Molten Glass & Iron Rain',
    fact: 'On hot Jupiter exoplanets like HD 189733b and WASP-76b, supersonic 8,700 km/h winds whip sideways clouds of vaporized silicate glass and liquid iron rain.',
  },
  {
    id: 'disc-2250',
    distanceLy: 2250,
    category: 'SCARY FACT',
    title: 'Cosmic Gamma-Ray Snipers',
    fact: 'A nearby Gamma-Ray Burst aimed within ~3,000 ly of Earth could strip away half our ozone layer in seconds, triggering mass extinction from solar UV radiation.',
  },
  {
    id: 'disc-2600',
    distanceLy: 2600,
    category: 'IMPORTANT FACT',
    title: 'The Veil Nebula Shockwave',
    fact: 'Roughly 2,400 ly away, a star 20× more massive than the Sun tore itself apart 10,000–20,000 years ago, leaving glowing supersonic curtains of ionized gas.',
  },
  {
    id: 'disc-3200',
    distanceLy: 3200,
    category: 'SCARY FACT',
    title: 'Pulsar Planet Graveyards',
    fact: 'Around millisecond pulsar PSR B1257+12 (~2,300 ly), three planets orbit a dead spinning star that bathes them in lethal X-rays—likely born from a destroyed companion.',
  },
  {
    id: 'disc-3800',
    distanceLy: 3800,
    category: 'KNOWLEDGE',
    title: 'Diamond-Core White Dwarfs',
    fact: 'As dead Sun-like stars cool over billions of years, their carbon-oxygen cores crystallize into planet-sized solid diamonds.',
  },
  {
    id: 'disc-4500',
    distanceLy: 4500,
    category: 'SCARY FACT',
    title: 'Magnetar Starquakes',
    fact: 'A magnetar’s magnetic field is so extreme it would rip iron atoms out of your blood from 1,000 km away. A single crust quake in 2004 ionized Earth’s upper atmosphere from 50,000 ly.',
  },
  {
    id: 'disc-5200',
    distanceLy: 5200,
    category: 'IMPORTANT FACT',
    title: 'Every Gold Atom’s Violent Birth',
    fact: 'Gold, platinum, and uranium cannot form inside normal stars—they are forged in seconds when two ultra-dense neutron stars spiral together and detonate as a kilonova.',
  },
  {
    id: 'disc-6000',
    distanceLy: 6000,
    category: 'KNOWLEDGE',
    title: 'Pillars of Creation Evaporating',
    fact: 'Located ~6,500 ly away in the Eagle Nebula, those iconic 5-light-year dust towers are slowly being sculpted—and eroded—by fierce radiation from nearby young stars.',
  },
  {
    id: 'disc-6500',
    distanceLy: 6500,
    category: 'IMPORTANT FACT',
    title: 'The Crab Nebula’s Guest Star',
    fact: 'In 1054 CE, astronomers worldwide recorded a "guest star" bright enough to read by at midnight for 23 days. Today its expanding ashes form the Crab Nebula (~6,500 ly).',
  },
  {
    id: 'disc-7000',
    distanceLy: 7000,
    category: 'SCARY FACT',
    title: 'Vacuum Decay & False Vacuums',
    fact: 'Quantum field theory hints the universe’s Higgs field may sit in a metastable "false vacuum". If it ever tunneled to a lower state, a bubble of new physics would erase all matter at light speed.',
  },
  {
    id: 'disc-8500',
    distanceLy: 8500,
    category: 'KNOWLEDGE',
    title: 'Spaghettification at the Horizon',
    fact: 'Falling feet-first into a stellar-mass black hole stretches you into a single-atom-wide strand of plasma before you even cross the event horizon.',
  },
  {
    id: 'disc-10000',
    distanceLy: 10000,
    category: 'IMPORTANT FACT',
    title: 'Beyond the Galactic Frontier',
    fact: 'You have outrun every standard mission chart. Out here, light itself takes ten millennia to cross the gulf between your hull and Earth.',
  },
];
