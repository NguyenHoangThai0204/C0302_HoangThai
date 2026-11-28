namespace C0302_HoangThai.Models.M0302;

public sealed record VocabularyList(string FileName, IReadOnlyList<VocabularyEntry> Entries);

public sealed record VocabularyEntry(
    string English, string Phonetics, string VietnameseReading, string PartOfSpeech, string Meaning,
    string? Group = null);
