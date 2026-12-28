# Websites beside Chrome

`sites.py` records websites, measures them in Chrome for Testing and in the viewer, and prints only numbers. A recording is
deleted as soon as it is measured: it belongs to others and is never uploaded.

    sh ../../build.sh                          # the library of letters, needs cargo
    sh build.sh "$PWD/viewer"                  # the viewer, needs blood
    export CHROME=... VIEW="$PWD/viewer" WORK="$(mktemp -d)"
    python3 sites.py small                     # the pages in small/, element by element
    python3 sites.py list.txt                  # lines: name address
    python3 causes.py                          # beginnings of mistakes, by the number of websites

Two yardsticks: the place on the page and the size within one point; and the size, and the place from the corner of the
element that a box hangs on. One early mistake moves all that follows: the first counts it for each element, the second once.
