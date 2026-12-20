import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { PrinterStatus } from '@koma/shared';
import { getSettings, updateSettings } from './db.js';

const execFileAsync = promisify(execFile);

export async function listSystemPrinters(): Promise<string[]> {
  if (process.platform !== 'win32') {
    return ['EPSON L3256 Series', 'Microsoft Print to PDF'];
  }
  try {
    const { stdout } = await execFileAsync(
      'powershell',
      ['-NoProfile', '-Command', 'Get-Printer | Select-Object -ExpandProperty Name'],
      { timeout: 4000 }
    );
    const printers = stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return printers.length > 0 ? printers : ['EPSON L3256 Series'];
  } catch {
    return ['EPSON L3256 Series'];
  }
}

export async function getPrinterStatus(): Promise<PrinterStatus> {
  const settings = getSettings();
  const availablePrinters = await listSystemPrinters();
  const connected =
    process.platform !== 'win32'
      ? true
      : availablePrinters.some((p) => p.toLowerCase().includes(settings.printerName.toLowerCase()));

  return {
    connected,
    printerName: settings.printerName,
    autoTile2x6: settings.autoTile2x6,
    paperUsed: settings.paperUsed,
    paperLimit: settings.paperLimit,
    availablePrinters
  };
}

/**
 * Sends a 300 DPI 4R image silently to the Windows print queue (e.g. EPSON L3256 Series)
 * using .NET System.Drawing.Printing.PrintDocument with zero popup dialogs.
 */
export async function printImageSilently(imagePath: string, copies = 1): Promise<{ simulated: boolean }> {
  if (!fs.existsSync(imagePath)) {
    throw new Error(`Print file not found: ${imagePath}`);
  }
  const settings = getSettings();
  const safeCopies = Math.max(1, Math.min(5, copies));

  if (process.platform !== 'win32') {
    // Non-Windows development environment: simulate print spooling cleanly
    await new Promise((r) => setTimeout(r, 400));
    updateSettings({ paperUsed: settings.paperUsed + safeCopies });
    return { simulated: true };
  }

  const escapedPath = imagePath.replace(/'/g, "''");
  const escapedPrinter = settings.printerName.replace(/'/g, "''");

  const psScript = `
Add-Type -AssemblyName System.Drawing
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = '${escapedPrinter}'
$doc.PrinterSettings.Copies = ${safeCopies}
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
$img = [System.Drawing.Image]::FromFile('${escapedPath}')
$handler = [System.Drawing.Printing.PrintPageEventHandler]{
  param($sender, $e)
  $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $e.Graphics.DrawImage($img, $e.PageBounds)
  $e.HasMorePages = $false
}
$doc.add_PrintPage($handler)
$doc.Print()
$img.Dispose()
$doc.Dispose()
`;

  await execFileAsync('powershell', ['-NoProfile', '-STA', '-Command', psScript], { timeout: 25000 });
  updateSettings({ paperUsed: settings.paperUsed + safeCopies });
  return { simulated: false };
}

export async function openFolderInExplorer(folderPath: string): Promise<void> {
  if (process.platform === 'win32') {
    await execFileAsync('explorer.exe', [folderPath]);
  }
}
