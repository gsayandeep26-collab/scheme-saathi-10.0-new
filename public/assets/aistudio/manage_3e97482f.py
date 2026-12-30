"""python manage.py seed | create-admin EMAIL NAME | run"""
import getpass
import json
import sys

from werkzeug.security import generate_password_hash

from app import catalog, create_app, db

app = create_app()


def main(args):
    command = args[0] if args else ""
    if command == "run":
        app.run(host="127.0.0.1", port=5000)
        return
    with app.app_context():
        if command == "seed":
            with open("data/schemes.json", encoding="utf-8") as fh:
                records = json.load(fh)
            # Never overwrite records an administrator may have edited.
            fresh = [r for r in records if not db.one("SELECT 1 FROM schemes WHERE slug=?", r["slug"])]
            count, errors = catalog.import_many(fresh)
            print(errors or f"Added {count} schemes.")
        elif command == "create-admin" and len(args) == 3:
            password = getpass.getpass("Password (12+ characters): ")
            if len(password) < 12:
                sys.exit("Too short.")
            db.run("INSERT INTO users(email,name,password_hash,role,created_at) VALUES(?,?,?,'admin',?)",
                   args[1].lower(), args[2], generate_password_hash(password), db.now())
            print("Administrator created.")
        else:
            print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
