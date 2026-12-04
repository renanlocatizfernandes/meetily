-- A ajuda ao vivo passa a valer para uma reunião só: liga-se na reunião (ou
-- em Configurações, para a próxima) e ela volta a desligada no fim da
-- gravação. Quem tinha deixado ligada para todas as reuniões começa desligado.
-- Roda uma única vez.
UPDATE live_assist_settings SET enabled = 0;
