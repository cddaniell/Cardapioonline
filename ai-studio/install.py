#!/usr/bin/env python3
"""Instala definições no projeto sem sobrescrever arquivos existentes."""
import argparse, pathlib, shutil, sys
ROOT=pathlib.Path(__file__).resolve().parent
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--project',type=pathlib.Path,default=pathlib.Path.cwd())
    args=p.parse_args()
    project=args.project.expanduser().resolve()
    if not project.is_dir(): p.error('O projeto precisa ser uma pasta existente.')
    src=ROOT/'.claude'
    copied=skipped=0
    for file in sorted(src.rglob('*.md')):
        dest=project/'.claude'/file.relative_to(src)
        if dest.exists():
            skipped+=1
            print('Preservado:',dest)
            continue
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(file,dest)
        copied+=1
    print(f'Instalação: {copied} novos arquivos; {skipped} preservados.')
    print('Abra o Claude Code na pasta do projeto e use /next-marketing.')
    print('Painel opcional: python studio.py (na pasta deste pacote).')
    return 0
if __name__=='__main__': sys.exit(main())
