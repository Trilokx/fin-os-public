# -*- coding: utf-8 -*-
"""Fin OS-werkboek - deterministische verwerking van ING-exports naar een werkboek.

De pijplijn is bewust LLM-vrij: bedragen, categorieen, interne overboekingen en
datakwaliteitscontroles komen volledig uit code en configuratie. Een LLM is
alleen nodig wanneer een nieuwe merchant nog geen regel heeft; die uitkomst
wordt daarna als regel vastgelegd in ``config/categorie-regels.csv``.
"""

__version__ = "0.1.0"
