import re
file_path = r'c:\Users\Jakub Kuchorz\Desktop\dashboardeta\Updated dashboardeta\rcp-backend\routes\reports.js'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace(
    'const monthStart = ${targetYear}--01;',
    'const monthStart = `${targetYear}-${String(targetMonth).padStart(2, \'0\')}-01`;'
)
content = content.replace(
    'const monthEnd = ${targetYear}--;',
    'const monthEnd = `${targetYear}-${String(targetMonth).padStart(2, \'0\')}-${lastDay}`;'
)

# Also fix the inner template literal
content = content.replace(
    'const dateStr = ${targetYear}--;',
    'const dateStr = `${targetYear}-${String(targetMonth).padStart(2, \'0\')}-${String(d).padStart(2, \'0\')}`;'
)

# Wait, let me just regenerate the whole excel_endpoint safely.
