// The soccer set. Every answer and number below was read from the source beside it on 23 December 2026.
// A fifth question (which pair of clubs first met earliest) is held back until its dates are confirmed.
// Review days are set before the end of the 2026-27 season, when three of these answers could change.

// Plain data: the schema and its types come later. Each address marked "to reopen" was read through a
// summarizing fetch, so it is opened again before anything from it is printed as an exact quote.

export const SOCCER = {
  id: 'soccer',
  title: 'Soccer',
  asOf: '2026-12-23',
  questions: [
    {
      id: 'q-barcelona-slogan',
      prompt: 'Which club’s slogan is “Més que un club” (More than a club)?',
      options: [
        { id: 'opt-liverpool', text: 'Liverpool' },
        { id: 'opt-barcelona', text: 'FC Barcelona' },
        { id: 'opt-bayern', text: 'Bayern München' },
        { id: 'opt-real-madrid', text: 'Real Madrid' },
      ],
      answerId: 'opt-barcelona',
      explanation: 'FC Barcelona calls “Més que un club” its slogan.',
      sources: [{ label: 'FC Barcelona', url: 'https://www.fcbarcelona.com/en/news/723765/50-years-of-more-than-a-club' }], // to reopen
    },
    {
      id: 'q-ucl-most-titles',
      prompt: 'Which club has won the European Cup and UEFA Champions League most often?',
      options: [
        { id: 'opt-milan', text: 'AC Milan' },
        { id: 'opt-bayern', text: 'Bayern München' },
        { id: 'opt-liverpool', text: 'Liverpool' },
        { id: 'opt-real-madrid', text: 'Real Madrid' },
      ],
      answerId: 'opt-real-madrid',
      explanation: 'Real Madrid has won it 15 times, as of 23 December 2026. AC Milan has 7; Bayern München and Liverpool have 6 each.',
      sources: [{ label: 'UEFA', url: 'https://www.uefa.com/uefachampionsleague/history/winners/' }], // to reopen
      reviewBy: '2027-05-01',
    },
    {
      id: 'q-pl-manager-most-titles',
      prompt: 'Which manager has won the most Premier League titles?',
      options: [
        { id: 'opt-wenger', text: 'Arsène Wenger' },
        { id: 'opt-ferguson', text: 'Sir Alex Ferguson' },
        { id: 'opt-dalglish', text: 'Kenny Dalglish' },
        { id: 'opt-mourinho', text: 'José Mourinho' },
      ],
      answerId: 'opt-ferguson',
      explanation: 'Sir Alex Ferguson won 13, as of 23 December 2026. Arsène Wenger and José Mourinho won 3 each, and Kenny Dalglish 1.',
      sources: [{ label: 'Premier League', url: 'https://www.premierleague.com/en/news/4660971/every-premier-league-title-winning-manager-in-history' }], // to reopen
      reviewBy: '2027-05-01',
    },
    {
      id: 'q-london-most-titles',
      prompt: 'Which London club has won England’s top division most often?',
      options: [
        { id: 'opt-chelsea', text: 'Chelsea' },
        { id: 'opt-tottenham', text: 'Tottenham Hotspur' },
        { id: 'opt-arsenal', text: 'Arsenal' },
        { id: 'opt-west-ham', text: 'West Ham United' },
      ],
      answerId: 'opt-arsenal',
      explanation: 'Arsenal has been champion 14 times, as of 23 December 2026. Chelsea has 6 titles, Tottenham Hotspur 2 and West Ham United none.',
      sources: [
        { label: 'Premier League', url: 'https://www.premierleague.com/en/news/4662306/arsenal-win-2025-26-premier-league-title-ending-22-year-wait-to-be-crowned-champions-again' }, // to reopen
        { label: 'Wikipedia: List of English football champions', url: 'https://en.wikipedia.org/wiki/List_of_English_football_champions' }, // to reopen
      ],
      reviewBy: '2027-05-01',
    },
  ],
};
