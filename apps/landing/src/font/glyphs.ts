/** The characters Hearthscale Rebellion draws, by group, as the font's character map lists them. */
export const CHARACTERS: readonly { name: string; letters: string }[] = [
  { name: 'Capitals', letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: 'Lowercase', letters: 'abcdefghijklmnopqrstuvwxyz' },
  { name: 'Figures', letters: '0123456789' },
  {
    name: 'Accented letters',
    letters:
      'ªµºÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłŃńŅņŇňŉŊŋŌōŎŏŐőŒœŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžſȘșȚțȷˆˇẞ',
  },
  {
    name: 'Cyrillic',
    letters:
      'ЀЁЂЃЄЅІЇЈЉЊЋЌЍЎЏАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюяѐёђѓєѕіїјљњћќѝўџҐґ',
  },
  {
    name: 'Greek',
    letters: 'ΆΈΉΊΌΎΏΐΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩΪΫάέήίΰαβγδεζηθικλμνξοπρςστυφχψωϊϋόύώ',
  },
  {
    name: 'Punctuation and symbols',
    letters:
      '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~¡¢£¤¥¦§¨©«¬®¯°±²³´¶·¸¹»¼½¾¿×÷˘˙˚˛˜˝;΄΅·–—‘’‚“”„•…‹›€₴₽№™',
  },
];

/** Letters with the forms the face picks between as you type: the letter, and the
 *  private-use codes the face draws each other form at. */
export const FORMS: readonly (readonly [string, readonly number[]])[] = [
  ['H', [0xe000]],
  ['e', [0xe001, 0xe007, 0xe00b, 0xe00d]],
  ['a', [0xe00e, 0xe005]],
  ['n', [0xe00a, 0xe00c]],
  ['S', [0xe01f, 0xe027, 0xe028]],
];
