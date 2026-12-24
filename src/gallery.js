import { APP_LINKS } from '../shared/app-links.js';

export const POSTERS = [
  {
    id: 'archives',
    title: 'C.A. Archives',
    side: 1,
    z: 6.5,
    text: 'Explore the stories, photographs and documents that preserve our fellowship’s history.',
    links: [['Visit museum.ca.org', 'https://museum.ca.org/']],
  },
  {
    id: 'fellowship',
    title: 'ca.org',
    side: -1,
    z: 13,
    text: 'Find meetings, literature and resources from Cocaine Anonymous.',
    links: [['Visit ca.org', 'https://ca.org/']],
  },
  {
    id: 'finder',
    title: 'C.A. Meeting Finder',
    side: 1,
    z: 20.5,
    text: 'Find a meeting near you with the C.A. Meeting Finder app.',
    links: [
      ['iOS · App Store', APP_LINKS.ios],
      ['Android · Google Play', APP_LINKS.android],
    ],
  },
];
export const posterImage = (poster) => '/posters/' + poster.id + '.svg';
