# Abgleich Lehre ↔ Prüfmittelverwaltung (seit 1.1098.1), läuft ohne Browser über Node
import subprocess, os, sys
haupt = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
r = subprocess.run(["node", "--import", "./pruefstand/pruefmittel_abgleich_lader.mjs", "pruefstand/pruefmittel_abgleich.mjs"],
                   cwd=haupt, capture_output=True, text=True)
print(r.stdout + r.stderr)
sys.exit(r.returncode)
