using System.Globalization;
using System.IO.Compression;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using ClosedXML.Excel;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;

namespace C0302_HoangThai.Service.S0302;

internal static class ExcelRowCompaction
{
    private const string SpreadsheetNamespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace Ns = SpreadsheetNamespace;
    private static readonly Regex RangeReference = new(@"^(\$?[A-Z]{1,3}\$?)([1-9][0-9]*)(?::(\$?[A-Z]{1,3}\$?)([1-9][0-9]*))?$",
        RegexOptions.CultureInvariant);

    public static bool TryWrite(Stream input, Stream output, int totalColumn, IReadOnlyDictionary<int, double> totals,
        List<int> deletedRows, Action<int> report)
    {
        string workbookPath;
        string sheetPath;
        string? stringsPath;

        // Workbooks with references that need Excel-aware row shifts use ClosedXML.
        using (var document = SpreadsheetDocument.Open(input, false))
        {
            var workbookPart = document.WorkbookPart;
            var sheets = workbookPart?.Workbook.Sheets?.Elements<Sheet>().ToArray();
            if (workbookPart is null || sheets is not { Length: 1 } || sheets[0].Id?.Value is not { } sheetId ||
                workbookPart.GetPartById(sheetId) is not WorksheetPart sheetPart || sheetPart.Parts.Any() ||
                sheetPart.ExternalRelationships.Any() || sheetPart.HyperlinkRelationships.Any() ||
                workbookPart.ExternalWorkbookParts.Any() || workbookPart.PivotTableCacheDefinitionParts.Any() ||
                workbookPart.CalculationChainPart is not null)
                return false;

            workbookPath = workbookPart.Uri.OriginalString.TrimStart('/');
            sheetPath = sheetPart.Uri.OriginalString.TrimStart('/');
            stringsPath = workbookPart.SharedStringTablePart?.Uri.OriginalString.TrimStart('/');
        }

        input.Position = 0;
        using var source = new ZipArchive(input, ZipArchiveMode.Read, leaveOpen: true);
        if (source.GetEntry(workbookPath) is not { } workbookEntry || source.GetEntry(sheetPath) is not { } sheetEntry ||
            source.Entries.Any(entry => entry.FullName.StartsWith("_xmlsignatures/", StringComparison.OrdinalIgnoreCase)))
            return false;

        XDocument workbook;
        using (var stream = workbookEntry.Open())
            workbook = XDocument.Load(stream);

        if (workbook.Root?.Element(Ns + "definedNames") is { } definedNames)
        {
            foreach (var name in definedNames.Elements())
            {
                int separator = name.Value.LastIndexOf('!');
                if (name.Name != Ns + "definedName" || (string?)name.Attribute("name") != "_xlnm._FilterDatabase" ||
                    (int?)name.Attribute("localSheetId") != 0 || separator < 1 ||
                    ShiftReference(name.Value[(separator + 1)..], deletedRows) is not { } shifted)
                    return false;

                name.Value = name.Value[..(separator + 1)] + shifted;
            }
        }

        using var destination = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true);
        using (var reader = XmlReader.Create(sheetEntry.Open(), new XmlReaderSettings { CloseInput = true }))
        using (var stream = destination.CreateEntry(sheetPath, CompressionLevel.Fastest).Open())
        using (var writer = XmlWriter.Create(stream))
        {
            if (!WriteWorksheet(reader, writer, totalColumn, totals, deletedRows, report))
                return false;
        }

        foreach (var entry in source.Entries)
        {
            if (entry.FullName == sheetPath)
                continue;

            using var target = destination.CreateEntry(entry.FullName, CompressionLevel.Fastest).Open();
            if (entry.FullName == workbookPath)
            {
                workbook.Save(target, System.Xml.Linq.SaveOptions.DisableFormatting);
                continue;
            }

            using var original = entry.Open();
            if (entry.FullName == stringsPath)
            {
                // Existing string indexes stay valid. The optional counts may change when rows are removed.
                using var reader = XmlReader.Create(original);
                using var writer = XmlWriter.Create(target);
                reader.MoveToContent();
                WriteElementStart(reader, writer, omitStringCounts: true);
                if (!reader.IsEmptyElement)
                {
                    reader.ReadStartElement();
                    while (reader.NodeType != XmlNodeType.EndElement && !reader.EOF)
                        writer.WriteNode(reader, defattr: false);
                }
                writer.WriteEndElement();
            }
            else
                original.CopyTo(target);
        }

        return true;
    }

    private static bool WriteWorksheet(XmlReader reader, XmlWriter writer, int totalColumn,
        IReadOnlyDictionary<int, double> totals, List<int> deletedRows, Action<int> report)
    {
        reader.MoveToContent();
        if (!reader.IsStartElement("worksheet", SpreadsheetNamespace))
            return false;

        WriteElementStart(reader, writer);
        reader.ReadStartElement();
        bool wroteRows = false;
        while (reader.MoveToContent() == XmlNodeType.Element)
        {
            if (reader.NamespaceURI != SpreadsheetNamespace)
                return false;

            switch (reader.LocalName)
            {
                case "sheetData":
                    if (wroteRows || !WriteRows(reader, writer, totalColumn, totals, deletedRows, report))
                        return false;
                    wroteRows = true;
                    break;
                case "dimension":
                case "autoFilter":
                    var element = (XElement)XNode.ReadFrom(reader);
                    foreach (var reference in element.DescendantsAndSelf().Attributes("ref"))
                    {
                        if (ShiftReference(reference.Value, deletedRows) is not { } shifted)
                            return false;
                        reference.Value = shifted;
                    }
                    element.WriteTo(writer);
                    break;
                case "sheetPr" or "sheetViews" or "sheetFormatPr" or "cols" or "sheetProtection" or
                    "printOptions" or "pageMargins" or "pageSetup" or "headerFooter":
                    writer.WriteNode(reader, defattr: false);
                    break;
                default:
                    return false;
            }
        }

        writer.WriteEndElement();
        return wroteRows;
    }

    private static bool WriteRows(XmlReader reader, XmlWriter writer, int totalColumn,
        IReadOnlyDictionary<int, double> totals, List<int> deletedRows, Action<int> report)
    {
        if (reader.IsEmptyElement)
            return false;

        WriteElementStart(reader, writer);
        reader.ReadStartElement();
        string totalLetter = XLHelper.GetColumnLetterFromNumber(totalColumn);
        int deleted = 0;
        int previousRow = 0;

        while (reader.IsStartElement("row", SpreadsheetNamespace))
        {
            var row = (XElement)XNode.ReadFrom(reader);
            if ((int?)row.Attribute("r") is not { } sourceRow || sourceRow <= previousRow)
                return false;

            previousRow = sourceRow;
            report(sourceRow);
            bool remove = deleted < deletedRows.Count && deletedRows[deleted] == sourceRow;
            bool replaceTotal = totals.TryGetValue(sourceRow, out double total);
            int destinationRow = sourceRow - deleted;
            string rowSuffix = destinationRow.ToString(CultureInfo.InvariantCulture);
            XElement? totalCell = null;
            XElement? nextCell = null;

            foreach (var cell in row.Elements())
            {
                if (cell.Name != Ns + "c" || cell.Attribute("cm") is not null || cell.Attribute("vm") is not null ||
                    cell.Elements().Any(child => child.Name != Ns + "v" && child.Name != Ns + "is") ||
                    cell.Attribute("r") is not { } address)
                    return false;

                int digitsAt = address.Value.AsSpan().IndexOfAnyInRange('0', '9');
                if (digitsAt < 1)
                    return false;

                string column = address.Value[..digitsAt];
                if (!remove && deleted > 0)
                    address.Value = column + rowSuffix;

                if (!replaceTotal)
                    continue;

                if (column == totalLetter)
                    totalCell = cell;
                else if (nextCell is null && (column.Length > totalLetter.Length ||
                    (column.Length == totalLetter.Length && string.CompareOrdinal(column, totalLetter) > 0)))
                    nextCell = cell;
            }

            if (remove)
            {
                deleted++;
                continue;
            }

            row.SetAttributeValue("r", rowSuffix);
            if (replaceTotal)
            {
                if (totalCell is null)
                {
                    totalCell = new XElement(Ns + "c", new XAttribute("r", totalLetter + rowSuffix));
                    if (nextCell is null)
                        row.Add(totalCell);
                    else
                        nextCell.AddBeforeSelf(totalCell);
                }

                totalCell.SetAttributeValue("t", null);
                totalCell.ReplaceNodes(new XElement(Ns + "v", XmlConvert.ToString(total)));
            }

            row.WriteTo(writer);
        }

        if (reader.NodeType != XmlNodeType.EndElement || deleted != deletedRows.Count)
            return false;

        reader.ReadEndElement();
        writer.WriteEndElement();
        return true;
    }

    private static string? ShiftReference(string reference, List<int> deletedRows)
    {
        var match = RangeReference.Match(reference);
        if (!match.Success)
            return null;

        int start = int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
        int beforeStart = deletedRows.BinarySearch(start);
        int newStart = start - (beforeStart >= 0 ? beforeStart : ~beforeStart);
        if (!match.Groups[4].Success)
            return beforeStart >= 0 ? null : FormattableString.Invariant($"{match.Groups[1].Value}{newStart}");

        int end = int.Parse(match.Groups[4].Value, CultureInfo.InvariantCulture);
        int throughEnd = deletedRows.BinarySearch(end);
        int newEnd = end - (throughEnd >= 0 ? throughEnd + 1 : ~throughEnd);
        return newEnd < newStart ? null : FormattableString.Invariant($"{match.Groups[1].Value}{newStart}:{match.Groups[3].Value}{newEnd}");
    }

    private static void WriteElementStart(XmlReader reader, XmlWriter writer, bool omitStringCounts = false)
    {
        writer.WriteStartElement(reader.Prefix, reader.LocalName, reader.NamespaceURI);
        while (reader.MoveToNextAttribute())
        {
            if (!omitStringCounts || reader.Name is not ("count" or "uniqueCount"))
                writer.WriteAttributeString(reader.Prefix, reader.LocalName, reader.NamespaceURI, reader.Value);
        }
        reader.MoveToElement();
    }
}
