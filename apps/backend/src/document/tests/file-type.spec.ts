import {
  getMimeType,
  isOfficeMimeType,
  isPdfMimeType,
  isSupportedMimeType,
  isTextMimeType,
  isWebMimeType,
} from '../utils/file-type';

describe('file types', () => {
  it.each([
    ['report.doc', isOfficeMimeType],
    ['report.docx', isOfficeMimeType],
    ['report.rtf', isOfficeMimeType],
    ['report.odt', isOfficeMimeType],
    ['table.xls', isOfficeMimeType],
    ['table.xlsx', isOfficeMimeType],
    ['table.ods', isOfficeMimeType],
    ['slides.ppt', isOfficeMimeType],
    ['slides.pptx', isOfficeMimeType],
    ['slides.odp', isOfficeMimeType],
    ['scan.pdf', isPdfMimeType],
    ['SCAN.PDF', isPdfMimeType],
    ['page.html', isWebMimeType],
    ['page.xhtml', isWebMimeType],
    ['notes.txt', isTextMimeType],
    ['notes.md', isTextMimeType],
    ['table.csv', isTextMimeType],
  ])('accepts %s and assigns it to exactly one group', (filename, isExpectedGroup) => {
    const mimeType = getMimeType(filename);
    const groups = [isOfficeMimeType, isPdfMimeType, isWebMimeType, isTextMimeType];

    expect(isSupportedMimeType(mimeType)).toBe(true);
    expect(groups.filter((isGroup) => isGroup(mimeType))).toEqual([isExpectedGroup]);
  });

  it.each(['photo.png', 'archive.zip', 'program.exe', 'unknown.arcivo', 'no-extension'])(
    'does not accept %s',
    (filename) => {
      expect(isSupportedMimeType(getMimeType(filename))).toBe(false);
    },
  );

  it('falls back to a generic type for unknown extensions', () => {
    expect(getMimeType('unknown.arcivo')).toBe('application/octet-stream');
  });
});
