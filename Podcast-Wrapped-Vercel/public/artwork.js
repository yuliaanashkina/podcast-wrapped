const artwork={},knownGenres={};
const demoArt={
  "The Daily": {
    "file": "daily",
    "url": "https://i.scdn.co/image/ab6765630000ba8ac209144b2c67a524fcbaa70c",
    "name": "The Daily"
  },
  "Hard Fork": {
    "file": "hard",
    "url": "https://i.scdn.co/image/ab6765630000ba8a37a4c8e5a5f95c3a81f36eb7",
    "name": "Hard Fork"
  },
  "This American Life": {
    "file": "life",
    "url": "https://i.scdn.co/image/ab6765630000ba8a91abbd997cff7b9b4497c930",
    "name": "This American Life"
  },
  "Planet Money": {
    "file": "planet",
    "url": "https://i.scdn.co/image/ab6765630000ba8aba50e2aeaa4c75e693ad3617",
    "name": "Planet Money"
  },
  "99% Invisible": {
    "file": "invisible",
    "url": "https://i.scdn.co/image/ab6765630000ba8ac6608ed650ee535e0b550515",
    "name": "99% Invisible"
  },
  "Science Friday": {
    "file": "science",
    "url": "https://i.scdn.co/image/ab6765630000ba8a08b98608ac99b0231d57c64e",
    "name": "Science Friday"
  },
  "Decoder": {
    "file": "decoder",
    "url": "https://i.scdn.co/image/ab6765630000ba8a3405a2492d1be716d2d8e75e",
    "name": "Decoder with Nilay Patel"
  },
  "The Journal": {
    "file": "journal",
    "url": "https://i.scdn.co/image/ab6765630000ba8afed98c4fdc504416141e9409",
    "name": "The Journal."
  },
  "Acquired": {
    "file": "acquired",
    "url": "https://i.scdn.co/image/ab6765630000ba8af9bd7049cea88c23693d1d1d",
    "name": "Acquired"
  },
  "Fresh Air": {
    "file": "fresh-air",
    "url": "https://i.scdn.co/image/ab6765630000ba8a3e5e20831273dbe40426a1bc",
    "name": "Fresh Air"
  },
  "Normal Gossip": {
    "file": "normal-gossip",
    "url": "https://i.scdn.co/image/ab6765630000ba8a81a4e1791c06e39830ea7f4f",
    "name": "Normal Gossip"
  },
  "On the Media": {
    "file": "media",
    "url": "https://i.scdn.co/image/ab6765630000ba8a2cf01ae7272adcd78284fe1a",
    "name": "On the Media"
  },
  "Hidden Brain": {
    "file": "hidden-brain",
    "url": "https://i.scdn.co/image/ab6765630000ba8ac54a32040a270e68dbabbeb2",
    "name": "Hidden Brain"
  },
  "Serial": {
    "file": "serial",
    "url": "https://i.scdn.co/image/ab6765630000ba8a02d742743e2ade52c0f1072f",
    "name": "Serial"
  },
  "The Ezra Klein Show": {
    "file": "ezra",
    "url": "https://i.scdn.co/image/ab6765630000ba8ae2838b9dffc9f39be3272540",
    "name": "The Ezra Klein Show"
  },
  "The Indicator": {
    "file": "indicator",
    "url": "https://i.scdn.co/image/ab6765630000ba8a1963f756582c7b56d62c13fd",
    "name": "The Indicator from Planet Money"
  },
  "Conan O’Brien Needs a Friend": {
    "file": "conan",
    "url": "https://i.scdn.co/image/ab6765630000ba8ae90acc085b4cb4c0cecf811a",
    "name": "Conan O’Brien Needs A Friend"
  },
  "Everything Everywhere Daily": {
    "file": "everywhere",
    "url": "https://i.scdn.co/image/ab6765630000ba8a3888fb1d7b6ff9acb45451eb",
    "name": "Everything Everywhere Daily: History, Science, Geography & More"
  },
  "Today, Explained": {
    "file": "explained",
    "url": "https://i.scdn.co/image/ab6765630000ba8a355605b0bd54feab6e457738",
    "name": "Today, Explained"
  },
  "Freakonomics Radio": {
    "file": "freakonomics",
    "url": "https://i.scdn.co/image/ab6765630000ba8ad8cbc1b0e35fb151ae472695",
    "name": "Freakonomics Radio"
  },
  "Song Exploder": {
    "file": "exploder",
    "url": "https://i.scdn.co/image/ab6765630000ba8ad10df910a507806f8c559542",
    "name": "Song Exploder"
  },
  "The Moth": {
    "file": "moth",
    "url": "https://i.scdn.co/image/ab6765630000ba8ac5db99796b9661de57e9e46d",
    "name": "The Moth"
  },
  "Reply All": {
    "file": "reply-all",
    "url": "https://i.scdn.co/image/ab6765630000ba8ab8d998a58b08ab9eca2c1b11",
    "name": "Reply All"
  },
  "Search Engine": {
    "file": "search-engine",
    "url": "https://i.scdn.co/image/ab6765630000ba8a742adcb6bf3b982d816d13e1",
    "name": "Search Engine"
  }
};
