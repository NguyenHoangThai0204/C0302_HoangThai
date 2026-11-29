using C0302_HoangThai.Models.M0302;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using System.Globalization;
using System.IO.Compression;
using System.Text;

namespace C0302_HoangThai.Controllers.C0302;

public class HocTapController(IMemoryCache cache, ILogger<HocTapController> logger) : Controller
{
    private const int MaxFileBytes = 5 * 1024 * 1024;
    private const int MaxExpandedBytes = 32 * 1024 * 1024;
    private const string SampleName = "4.Vocabulary.xlsx";

    [HttpGet]
    public IActionResult Index()
    {
        var sample = cache.GetOrCreate("HocTap.SampleVocabulary", _ =>
        {
            const string resourceName = "C0302_HoangThai.Data.tuvung.xlsx";
            using var stream = typeof(HocTapController).Assembly.GetManifestResourceStream(resourceName);
            if (stream is null)
            {
                logger.LogWarning("Không tìm thấy workbook từ vựng mẫu được nhúng: {ResourceName}", resourceName);
                return new VocabularyList(string.Empty, []);
            }

            return new VocabularyList(SampleName, ReadEntries(stream));
        });
        return View(sample);
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes + 64 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxFileBytes + 64 * 1024)]
    public IActionResult Import(IFormFile? excelFile)
    {
        if (excelFile is null || excelFile.Length == 0)
            return BadRequest(new { message = "Vui lòng chọn file Excel có dữ liệu." });

        var fileName = Path.GetFileName(excelFile.FileName.Replace('\\', '/'));
        if (!string.Equals(Path.GetExtension(fileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { message = "Vui lòng chọn file Excel định dạng .xlsx." });

        if (excelFile.Length > MaxFileBytes)
            return BadRequest(new { message = "File Excel vượt quá dung lượng 5 MB." });

        try
        {
            using var stream = excelFile.OpenReadStream();
            using (var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true))
            {
                if (archive.Entries.Sum(entry => entry.Length) > MaxExpandedBytes)
                    return BadRequest(new { message = "Dữ liệu trong file Excel quá lớn." });
            }
            stream.Position = 0;

            var entries = ReadEntries(stream);
            if (entries.Count == 0)
                return BadRequest(new { message = "Trang tính đầu tiên cần có tên nhóm ở cột C, từ tiếng Anh ở cột D và nghĩa tiếng Việt ở cột E (hoặc dùng mẫu cũ cột B–F)." });

            return Ok(new VocabularyList(fileName, entries));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Không thể đọc file Excel từ vựng.");
            return BadRequest(new { message = "Không đọc được file Excel. Hãy kiểm tra file rồi thử lại." });
        }
    }

    private static IReadOnlyList<VocabularyEntry> ReadEntries(Stream stream)
    {
        using var workbook = new XLWorkbook(stream);
        var worksheet = workbook.Worksheets.FirstOrDefault();
        if (worksheet is null)
            return [];

        var rows = worksheet.RowsUsed().ToList();
        var hasLegacyEntries = rows.Any(row => ReadCell(row.Cell(2)).Length > 0 && ReadCell(row.Cell(6)).Length > 0);
        var groupedLayout = rows.Any(row => IsHeader(ReadCell(row.Cell(4)), ReadCell(row.Cell(5)))) ||
            (!rows.Any(row => IsHeader(ReadCell(row.Cell(2)), ReadCell(row.Cell(6)))) &&
             rows.Any(row => IsGroupedDataRow(row, hasLegacyEntries)));

        return rows.Select(row => groupedLayout
                ? new VocabularyEntry(
                    ReadCell(row.Cell(4)), ReadCell(row.Cell(6)), ReadCell(row.Cell(7)),
                    ReadCell(row.Cell(8)), ReadCell(row.Cell(5)), ReadGroup(row))
                : new VocabularyEntry(
                    ReadCell(row.Cell(2)), ReadCell(row.Cell(3)), ReadCell(row.Cell(4)),
                    ReadCell(row.Cell(5)), ReadCell(row.Cell(6))))
            .Where(entry => (!groupedLayout || entry.Group is not null) &&
                entry.English.Length > 0 && entry.Meaning.Length > 0 &&
                !IsHeader(entry.English, entry.Meaning))
            .Distinct()
            .ToList();
    }

    private static string ReadCell(IXLCell cell) =>
        (cell.HasFormula ? cell.CachedValue.ToString() : cell.GetString()).Trim();

    private static bool IsGroupedDataRow(IXLRow row, bool hasLegacyEntries)
    {
        var group = ReadCell(row.Cell(3));
        return KnownGroup(group) is not null ||
            (group.Length > 0 && ReadCell(row.Cell(4)).Length > 0 && ReadCell(row.Cell(5)).Length > 0 &&
             (!hasLegacyEntries || ReadCell(row.Cell(7)).Length > 0 || ReadCell(row.Cell(8)).Length > 0));
    }

    private static string? ReadGroup(IXLRow row)
    {
        var group = ReadCell(row.Cell(3)).Normalize();
        return group.Length == 0 ? null : KnownGroup(group) ?? group;
    }

    private static string? KnownGroup(string group)
    {
        var key = string.Concat(group.ToLowerInvariant().Normalize(NormalizationForm.FormD)
            .Where(character => !char.IsWhiteSpace(character) && char.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark));
        return key switch
        {
            "hoc" => "Học",
            "kiemtra" or "hocgap" => "Kiểm tra",
            _ => null
        };
    }

    private static bool IsHeader(string englishValue, string meaningValue)
    {
        var english = HeaderKey(englishValue);
        var meaning = HeaderKey(meaningValue);
        return (english is "tuvung" or "tutienganh" or "tienganh" or "english" or "englishword" or "word" or "vocabulary")
            && (meaning is "nghiatiengviet" or "nghiaviet" or "nghiatv" or "nghia" or "tiengviet" or "vietnamese" or "vietnamesemeaning" or "meaning" or "translation");
    }

    private static string HeaderKey(string value) =>
        string.Concat(value.ToLowerInvariant().Normalize(NormalizationForm.FormD).Where(char.IsAsciiLetter));
}
