# test_mongo.py
from pymongo import MongoClient

try:
    # Tenta conectar ao MongoDB
    client = MongoClient('mongodb://localhost:27017/')
    
    # Testa a conexão
    client.admin.command('ping')
    print(" Conexão com MongoDB estabelecida com sucesso!")
    
    # Lista databases
    print("\n Databases disponíveis:")
    for db in client.list_databases():
        print(f"  - {db['name']}")
    
except Exception as e:
    print(f" Erro ao conectar ao MongoDB: {e}")
    print("\n Soluções possíveis:")
    print("1. Verifique se MongoDB está rodando (services.msc)")
    print("2. Execute como admin: 'net start MongoDB'")
    print("3. Reinicie o computador")