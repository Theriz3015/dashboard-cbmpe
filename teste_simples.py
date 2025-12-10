# teste_simples.py
import socket

print("🔄 Testando se MongoDB está acessível na porta 27017...")

try:
    # Tenta conectar na porta do MongoDB
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(2)  # 2 segundos timeout
    result = sock.connect_ex(('localhost', 27017))
    
    if result == 0:
        print("✅ PORTA 27017 está ABERTA! MongoDB provavelmente está rodando.")
    else:
        print("❌ PORTA 27017 está FECHADA. MongoDB não está rodando.")
    
    sock.close()
    
except Exception as e:
    print(f"⚠️ Erro: {e}")