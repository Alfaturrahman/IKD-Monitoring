import assert from 'node:assert/strict'
import readXlsxFile from 'read-excel-file/node'

const file = process.argv[2]
assert(file, 'Usage: node scripts/check-elderly-import.mjs <file.xlsx>')

const sheets = await readXlsxFile(file)
const rows = (sheets.find(({ sheet }) => sheet.toLowerCase().includes('lansia')) ?? sheets[0])?.data ?? []
const normalize = (value) => String(value ?? '').trim().toLowerCase()
const required = ['nama lengkap', 'nomor nik', 'alamat lengkap', 'tanggal lahir', 'umur', 'jenis kelamin', 'no hp', 'catatan kesehatan']
const headerIndex = rows.findIndex((row) => required.slice(0, 6).every((header) => row.some((cell) => normalize(cell) === header)))
assert(headerIndex >= 0, 'Header data lansia tidak ditemukan')

const headers = rows[headerIndex].map(normalize)
assert(required.every((header) => headers.includes(header)), 'Kolom data lansia tidak lengkap')
const records = rows.slice(headerIndex + 1).filter((row) => String(row[headers.indexOf('nama lengkap')] ?? '').trim())
assert(records.length > 0, 'Tidak ada data lansia yang dapat diimpor')
console.log(`${records.length} data lansia siap diimpor dari baris header ${headerIndex + 1}.`)
