# Java ↔ TypeScript parity tests

`golden/legacy-golden.json` was produced by running the **original, unmodified Java services**
(`legacy-java-backup/src`) through `java-harness/parity/GoldenGenerator.java`.
The tests in this folder replay the same inputs through the TypeScript port in `backend/src/domain`
and require exactly equal numbers and texts.

You do **not** need Java to run the tests — the golden file is committed.

## Regenerating the golden file (optional, needs a JDK)

From the project root, in PowerShell:

```powershell
New-Item -ItemType Directory -Path "$env:TEMP\scpm-legacy-bin","$env:TEMP\scpm-harness-bin" -Force
$files = Get-ChildItem -Path "legacy-java-backup\src" -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName
javac -nowarn -d "$env:TEMP\scpm-legacy-bin" $files
javac -nowarn -cp "$env:TEMP\scpm-legacy-bin" -d "$env:TEMP\scpm-harness-bin" backend\tests\parity\java-harness\parity\GoldenGenerator.java
java "-Djava.awt.headless=true" -cp "$env:TEMP\scpm-legacy-bin;$env:TEMP\scpm-harness-bin" parity.GoldenGenerator backend\tests\parity\golden\legacy-golden.json 24
```

The MySQL connector jar is deliberately left off the classpath, so the Java code runs in its
in-memory mode and never touches a database. Dates in the scenarios are relative to the day the
generator runs; the day is stored in the file and passed to the TypeScript code as "today".
