# Builds engine.nes: the empty engine ROM the web app fills with game data.
engine.nes: engine.asm battle.asm items.asm saves.asm music.asm nes.cfg
	ca65 -g -o engine.o engine.asm
	ld65 -C nes.cfg -o engine.nes -Ln engine.lbl engine.o
	rm -f engine.o
